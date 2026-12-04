/*
 * vendor/maillayer.js — zero-CDN mailto / sms / webmail / clipboard helper
 * amc-agent-kit v0.1.0-experimental
 *
 * Classic script. No imports, no fetch, no XHR, no telemetry, no storage.
 * Assigns `globalThis.MAILlayer` so it works from a <script> tag, a file://
 * page, or a pasted console snippet. Also exposes module.exports when present.
 *
 * Two jobs:
 *   1. Turn a composed message into a URL a human can hand to their own mail
 *      client. This module never sends anything itself.
 *   2. Encode / decode the scheduling link fragment, with an allowlist and an
 *      AIR field guard, so value-related fields cannot be smuggled into a
 *      shared link by renaming a key.
 */
(function (root) {
  'use strict';

  var VERSION = '0.1.0-experimental';
  var TAG_PREFIX = '[AMC-KIT]';

  /*
   * Field names that must never travel in an outbound message or a shared link.
   * Matched case-insensitively against a normalized (non-alphanumeric stripped)
   * key, so `loanAmount`, `loan_amount`, `Loan-Amount` and `loanamount` all hit.
   */
  var AIR_FORBIDDEN_FIELDS = [
    'price',
    'purchaseprice',
    'contractprice',
    'saleprice',
    'listprice',
    'offerprice',
    'loanamount',
    'loanvalue',
    'ltv',
    'loantovalue',
    'value',
    'estimatedvalue',
    'targetvalue',
    'appraisedvalue',
    'propertyvalue',
    'marketvalue',
    'priorvalue',
    'comparablevalue',
    'downpayment',
    'ratelock',
    'closingpressure'
  ];

  /* Human-language phrases that flag a message body. A grep, not a lawyer. */
  var AIR_PHRASES = [
    'appraised value',
    'estimated value',
    'target value',
    'prior appraisal',
    'contract price',
    'purchase price',
    'sale price',
    'loan amount',
    'loan-to-value',
    'loan to value',
    'ltv',
    'rate lock',
    'make the number',
    'hit the number'
  ];

  var SCHEDULE_ALLOWED_KEYS = ['orderId', 'address', 'slots', 'replyTo', 'ts'];
  var SLOT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

  function log(event, message, detail) {
    var line = TAG_PREFIX + '[' + event + '] ' + message;
    if (detail) line += ' | detail=' + detail;
    if (typeof console !== 'undefined' && console && console.log) console.log(line);
    return line;
  }

  function normalizeKey(key) {
    return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function AirFieldError(message) {
    var err = new Error(message);
    err.name = 'AirFieldError';
    err.code = 'AIR_FIELD_BLOCKED';
    return err;
  }

  /* Throws on any forbidden key in a flat object, at any depth. */
  function guardAirFields(obj, path) {
    path = path || '';
    if (obj === null || obj === undefined) return obj;
    if (Array.isArray(obj)) {
      obj.forEach(function (item, i) {
        guardAirFields(item, path + '[' + i + ']');
      });
      return obj;
    }
    if (typeof obj !== 'object') return obj;

    Object.keys(obj).forEach(function (key) {
      var normalized = normalizeKey(key);
      if (AIR_FORBIDDEN_FIELDS.indexOf(normalized) !== -1) {
        log('STUCK', 'AIR field blocked', 'field=' + (path ? path + '.' : '') + key);
        throw AirFieldError(
          'AIR guard: "' + key + '" is a valuation-related field and may not be sent or linked (AGENTS.md §3.2).'
        );
      }
      if (obj[key] && typeof obj[key] === 'object') {
        guardAirFields(obj[key], path ? path + '.' + key : key);
      }
    });
    return obj;
  }

  /* Scans a message body for AIR language. Returns {ok, hits[]}. Never throws. */
  function checkAirText(text) {
    var body = String(text == null ? '' : text).toLowerCase();
    var hits = [];
    AIR_PHRASES.forEach(function (phrase) {
      if (body.indexOf(phrase) !== -1) hits.push(phrase);
    });
    /* Bare currency amounts are suspicious in access copy but not automatically
     * forbidden (a lockbox reimbursement is legitimate), so report, don't block. */
    var money = body.match(/\$\s?\d[\d,]*(\.\d{2})?/g);
    var result = { ok: hits.length === 0, hits: hits };
    if (money) result.amounts = money;
    return result;
  }

  function enc(value) {
    return encodeURIComponent(String(value == null ? '' : value));
  }

  function dec(value) {
    try {
      return decodeURIComponent(String(value).replace(/\+/g, '%20'));
    } catch (err) {
      return String(value);
    }
  }

  function normalizePhone(phone) {
    var raw = String(phone == null ? '' : phone).trim();
    var plus = raw.charAt(0) === '+';
    var digits = raw.replace(/[^0-9]/g, '');
    return (plus ? '+' : '') + digits;
  }

  function buildMailtoLink(opts) {
    opts = opts || {};
    if (!opts.to) throw new Error('buildMailtoLink: "to" is required');
    guardAirFields(opts);
    var params = [];
    if (opts.subject) params.push('subject=' + enc(opts.subject));
    if (opts.body) params.push('body=' + enc(opts.body));
    if (opts.cc) params.push('cc=' + enc(opts.cc));
    if (opts.bcc) params.push('bcc=' + enc(opts.bcc));
    var url = 'mailto:' + enc(opts.to);
    if (params.length) url += '?' + params.join('&');
    log('STEP', 'built mailto', 'chars=' + url.length);
    return url;
  }

  /*
   * `?&body=` is the most broadly compatible suffix: iOS Mail, Android
   * Messages and most desktop handlers accept the body param with either
   * separator, and the doubled delimiter survives clients that rewrite the
   * query string.
   */
  /*
   * `to` is optional: an empty recipient produces `sms:?&body=...`, which lets
   * the phone's own message app ask who to send to. That is the correct
   * behaviour for a reply from a web page, where the page has no business
   * knowing the operator's mobile number.
   */
  function buildSmsLink(opts) {
    opts = opts || {};
    guardAirFields(opts);
    var phone = normalizePhone(opts.to);
    if (opts.to && !phone) throw new Error('buildSmsLink: "to" has no digits');
    var url = 'sms:' + phone;
    if (opts.body) url += '?&body=' + enc(opts.body);
    log('STEP', 'built sms link', 'chars=' + url.length + ' to=' + (phone ? 'set' : 'unset'));
    return url;
  }

  var WEBMAIL_PROVIDERS = {
    gmail: function (o) {
      return (
        'https://mail.google.com/mail/?view=cm&fs=1' +
        '&to=' + enc(o.to || '') +
        '&su=' + enc(o.subject || '') +
        '&body=' + enc(o.body || '')
      );
    },
    outlook: function (o) {
      return (
        'https://outlook.office.com/mail/deeplink/compose' +
        '?to=' + enc(o.to || '') +
        '&subject=' + enc(o.subject || '') +
        '&body=' + enc(o.body || '')
      );
    }
  };

  function buildWebmailLink(opts) {
    opts = opts || {};
    guardAirFields(opts);
    var provider = String(opts.provider || 'gmail').toLowerCase();
    var build = WEBMAIL_PROVIDERS[provider];
    if (!build) throw new Error('buildWebmailLink: unknown provider "' + provider + '"');
    log('STEP', 'built webmail link', 'provider=' + provider);
    return build(opts);
  }

  /* Splits a "start/end" window into parts without assuming a timezone. */
  function parseSlot(slot) {
    var text = String(slot == null ? '' : slot);
    if (!SLOT_PATTERN.test(text)) {
      throw new Error(
        'parseSlot: expected "YYYY-MM-DDTHH:MM/YYYY-MM-DDTHH:MM", got "' + text + '"'
      );
    }
    var parts = text.split('/');
    return { start: parts[0], end: parts[1] };
  }

  /*
   * Encodes the scheduling payload into a URL fragment. Fragment, not query:
   * the browser never transmits it, so a link pasted into a public channel
   * cannot leak an address into a server access log.
   */
  function buildScheduleHash(opts) {
    opts = opts || {};
    Object.keys(opts).forEach(function (key) {
      if (SCHEDULE_ALLOWED_KEYS.indexOf(key) === -1) {
        log('STUCK', 'schedule link rejected unknown key', 'key=' + key);
        throw new Error(
          'buildScheduleHash: "' + key + '" is not an allowed schedule-link field. Allowed: ' +
            SCHEDULE_ALLOWED_KEYS.join(', ')
        );
      }
    });
    guardAirFields(opts);
    if (!opts.orderId) throw new Error('buildScheduleHash: "orderId" is required');

    var slots = opts.slots || [];
    if (!Array.isArray(slots)) throw new Error('buildScheduleHash: "slots" must be an array');
    slots.forEach(parseSlot);

    var params = [];
    params.push('o=' + enc(opts.orderId));
    if (opts.address) params.push('a=' + enc(opts.address));
    if (slots.length) params.push('s=' + enc(slots.join('|')));
    if (opts.replyTo) params.push('r=' + enc(opts.replyTo));
    var ts = typeof opts.ts === 'number' ? opts.ts : Date.now();
    params.push('t=' + enc(ts));
    log('STEP', 'built schedule hash', 'slots=' + slots.length);
    return params.join('&');
  }

  function buildScheduleLink(opts) {
    opts = opts || {};
    if (!opts.base) throw new Error('buildScheduleLink: "base" is required');
    var base = String(opts.base).split('#')[0];
    /* Forward only allowlisted fields: `base` is transport, not payload, and
     * passing the raw opts to the encoder would fail its own allowlist. */
    var payload = {};
    SCHEDULE_ALLOWED_KEYS.forEach(function (key) {
      if (key in opts) payload[key] = opts[key];
    });
    var hash = buildScheduleHash(payload);
    log('STEP', 'built schedule link', 'chars=' + (base.length + hash.length + 1));
    return base + '#' + hash;
  }

  function parseScheduleHash(hash) {
    if (!hash) return null;
    var raw = String(hash).replace(/^#/, '');
    if (!raw) return null;
    var out = { orderId: '', address: '', slots: [], replyTo: '', ts: null };
    raw.split('&').forEach(function (pair) {
      if (!pair) return;
      var idx = pair.indexOf('=');
      var key = idx === -1 ? pair : pair.slice(0, idx);
      var value = idx === -1 ? '' : dec(pair.slice(idx + 1));
      if (key === 'o') out.orderId = value;
      else if (key === 'a') out.address = value;
      else if (key === 'r') out.replyTo = value;
      else if (key === 't') out.ts = value ? Number(value) : null;
      else if (key === 's') {
        out.slots = value
          .split('|')
          .filter(Boolean)
          .map(function (slot) {
            try {
              return parseSlot(slot);
            } catch (err) {
              return { start: slot, end: '', invalid: true };
            }
          });
      }
    });
    if (!out.orderId) return null;
    return out;
  }

  function isStale(ts, staleAfterHours) {
    if (!ts) return false;
    var hours = typeof staleAfterHours === 'number' ? staleAfterHours : 72;
    return Date.now() - Number(ts) > hours * 3600 * 1000;
  }

  /*
   * Builds the two reply paths for a chosen window. The body is deliberately
   * short: the reply is a fact ("this window works"), not a conversation.
   */
  function buildReplyLinks(opts) {
    opts = opts || {};
    if (!opts.orderId) throw new Error('buildReplyLinks: "orderId" is required');
    if (!opts.chosenSlot) throw new Error('buildReplyLinks: "chosenSlot" is required');
    guardAirFields(opts);
    var slot = parseSlot(opts.chosenSlot);
    var tag = '[AMC-' + opts.orderId + ']';
    var body =
      tag + '\n\n' +
      'This window works for me: ' + slot.start.replace('T', ' ') + ' – ' + slot.end.replace('T', ' ') + '\n\n' +
      'Sent from the scheduling link for ' + (opts.address || 'this property') + '.';
    var result = { text: body, mailto: '', sms: '' };
    if (opts.replyTo) {
      result.mailto = buildMailtoLink({
        to: opts.replyTo,
        subject: tag + ' Confirmed window',
        body: body
      });
    }
    result.sms = buildSmsLink({ to: opts.replyPhone || '', body: body });
    log('STEP', 'built reply links', 'mailto=' + !!result.mailto + ' sms=' + !!result.sms);
    return result;
  }

  /* One entry point for the composer UI. Never sends; returns a descriptor. */
  function compose(opts) {
    opts = opts || {};
    guardAirFields(opts);
    var air = checkAirText(opts.body);
    var channel = String(opts.channel || 'mailto').toLowerCase();
    var url = '';
    if (channel === 'mailto') url = buildMailtoLink(opts);
    else if (channel === 'sms') url = buildSmsLink(opts);
    else if (channel === 'gmail' || channel === 'outlook') {
      url = buildWebmailLink({ provider: channel, to: opts.to, subject: opts.subject, body: opts.body });
    } else throw new Error('compose: unknown channel "' + channel + '"');
    return { channel: channel, url: url, text: opts.body || '', air: air };
  }

  function copyText(text) {
    var value = String(text == null ? '' : text);
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value).then(
        function () {
          log('STEP', 'copied to clipboard', 'chars=' + value.length);
          return true;
        },
        function () {
          return legacyCopy(value);
        }
      );
    }
    return Promise.resolve(legacyCopy(value));
  }

  function legacyCopy(value) {
    if (typeof document === 'undefined') return false;
    var area = document.createElement('textarea');
    area.textContent = value;
    area.setAttribute('readonly', 'readonly');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(area);
    log('STEP', 'legacy copy', 'ok=' + ok);
    return ok;
  }

  var API = {
    VERSION: VERSION,
    AIR_FORBIDDEN_FIELDS: AIR_FORBIDDEN_FIELDS,
    AIR_PHRASES: AIR_PHRASES,
    SCHEDULE_ALLOWED_KEYS: SCHEDULE_ALLOWED_KEYS,
    guardAirFields: guardAirFields,
    checkAirText: checkAirText,
    normalizePhone: normalizePhone,
    buildMailtoLink: buildMailtoLink,
    buildSmsLink: buildSmsLink,
    buildWebmailLink: buildWebmailLink,
    buildScheduleHash: buildScheduleHash,
    buildScheduleLink: buildScheduleLink,
    parseScheduleHash: parseScheduleHash,
    parseSlot: parseSlot,
    isStale: isStale,
    buildReplyLinks: buildReplyLinks,
    compose: compose,
    copyText: copyText,
    log: log
  };

  root.MAILlayer = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
