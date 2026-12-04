/*
 * tools/dom-extractors.js — read-only portal readers
 * amc-agent-kit v0.1.0-experimental
 *
 * Classic script. Assigns `globalThis.AMCKitExtractors`. No imports, no
 * network calls, no dependency on any framework.
 *
 * HARD RULE: this file must remain incapable of mutating a page. It never
 * triggers a control, never submits a form, and never assigns to a form field.
 * tests/verify.mjs scans this source for those operations; do not add them.
 *
 * Typical use (page console, or a browser MCP evaluate):
 *   AMCKitExtractors.tableToJson(document.querySelector('#orderGrid table'), { headerRow: true })
 *   AMCKitExtractors.snapshotFormFields(document)
 *   AMCKitExtractors.findOrderRow(rows, { orderId: 'ORD-1042' })
 *   AMCKitExtractors.diffFields(fields, { inspection_date: '2026-12-08' })
 */
(function (root) {
  'use strict';

  var VERSION = '0.1.0-experimental';
  var TAG = '[AMC-KIT]';

  function log(event, message, detail) {
    var line = TAG + '[' + event + '] ' + message;
    if (detail) line += ' | detail=' + detail;
    if (typeof console !== 'undefined' && console && console.log) console.log(line);
    return line;
  }

  function toArray(list) {
    if (!list) return [];
    if (Array.isArray(list)) return list.slice();
    var out = [];
    var length = typeof list.length === 'number' ? list.length : 0;
    for (var i = 0; i < length; i += 1) out.push(list[i]);
    return out;
  }

  function textOf(node) {
    if (!node) return '';
    var raw = node.innerText;
    if (typeof raw !== 'string' || !raw) raw = node.textContent;
    return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  }

  /*
   * "Order #" must become `order_id`, not `order`: every caller resolves rows
   * through findOrderRow, whose default id key is `order_id`, and a silent
   * mismatch there would make every order look unmatched. A bare `#` in a
   * portal header is the conventional way of saying "number".
   */
  function slugHeader(label, index) {
    var slug = String(label || '')
      .toLowerCase()
      .replace(/#/g, ' id ')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return slug || 'col_' + index;
  }

  /*
   * Table -> array of plain objects.
   * opts.headerRow: treat row 0 as headers (default true)
   * opts.maxRows:   hard cap, because a 400-row JSON blob in context is waste
   * opts.columns:   optional canonical names to apply positionally
   */
  function tableToJson(table, opts) {
    opts = opts || {};
    var headerRow = opts.headerRow !== false;
    var maxRows = typeof opts.maxRows === 'number' ? opts.maxRows : 500;
    if (!table || !table.rows) {
      log('STUCK', 'tableToJson: no table or table.rows');
      return [];
    }
    var rows = toArray(table.rows);
    if (!rows.length) {
      log('STUCK', 'tableToJson: table has zero rows');
      return [];
    }
    var startIndex = 0;
    var keys = [];
    if (headerRow) {
      var headerCells = toArray(rows[0].cells || []);
      keys = headerCells.map(function (cell, i) {
        return opts.columns && opts.columns[i] ? opts.columns[i] : slugHeader(textOf(cell), i);
      });
      startIndex = 1;
    } else {
      var width = toArray(rows[0].cells || []).length;
      for (var i = 0; i < width; i += 1) {
        keys.push('col_' + i);
      }
    }
    if (!keys.length) {
      log('STUCK', 'tableToJson: header row produced no columns');
      return [];
    }

    var results = [];
    for (var r = startIndex; r < rows.length && results.length < maxRows; r += 1) {
      var cells = toArray(rows[r].cells || []);
      if (!cells.length) continue;
      var record = {};
      keys.forEach(function (key, c) {
        record[key] = c < cells.length ? textOf(cells[c]) : '';
      });
      /* Drop blank spacer rows rather than emitting empty objects. */
      var hasContent = Object.keys(record).some(function (k) {
        return record[k] !== '';
      });
      if (hasContent) results.push(record);
    }
    log('STEP', 'tableToJson', 'rows=' + results.length + ' cols=' + keys.length);
    return results;
  }

  /* Small helper so a skill can ask for five columns instead of all of them. */
  function pick(rows, keys) {
    var wanted = toArray(keys);
    var out = toArray(rows).map(function (row) {
      var slim = {};
      wanted.forEach(function (key) {
        slim[key] = row ? row[key] : undefined;
      });
      return slim;
    });
    log('STEP', 'pick', 'rows=' + out.length + ' keys=' + wanted.length);
    return out;
  }

  /*
   * Form snapshot. Skips password, hidden, submit, button, reset and file
   * inputs: passwords must never be read into a transcript (AGENTS.md §5.3),
   * and the rest are noise.
   */
  var SKIPPED_INPUT_TYPES = ['password', 'hidden', 'submit', 'button', 'reset', 'file', 'image'];

  function labelFor(el) {
    var labels = el.labels;
    if (labels && labels.length) {
      var text = textOf(labels[0]);
      if (text) return text;
    }
    if (el.getAttribute) {
      var aria = el.getAttribute('aria-label');
      if (aria) return String(aria).trim();
      var placeholder = el.getAttribute('placeholder');
      if (placeholder) return String(placeholder).trim();
      if (typeof el.closest === 'function') {
        var wrapper = el.closest('label');
        if (wrapper) {
          var wrapperText = textOf(wrapper);
          if (wrapperText) return wrapperText;
        }
      }
    }
    return '';
  }

  function snapshotFormFields(scope) {
    var target = scope || (typeof document !== 'undefined' ? document : null);
    if (!target || typeof target.querySelectorAll !== 'function') {
      log('STUCK', 'snapshotFormFields: no document scope');
      return [];
    }
    var nodes = toArray(target.querySelectorAll('input, select, textarea'));
    var fields = [];
    var skipped = 0;
    nodes.forEach(function (el) {
      var tag = String(el.tagName || '').toLowerCase();
      var type = String(el.getAttribute ? el.getAttribute('type') || '' : '').toLowerCase();
      if (tag === 'input') {
        if (SKIPPED_INPUT_TYPES.indexOf(type) !== -1) {
          skipped += 1;
          return;
        }
        if (type === 'checkbox' || type === 'radio') {
          fields.push({
            name: el.name || el.id || '',
            id: el.id || '',
            tag: 'input',
            type: type,
            label: labelFor(el),
            checked: !!el.checked
          });
          return;
        }
      }
      fields.push({
        name: el.name || el.id || '',
        id: el.id || '',
        tag: tag,
        type: type || tag,
        label: labelFor(el),
        value: el.value == null ? '' : String(el.value),
        disabled: !!el.disabled,
        readonly: !!el.readOnly
      });
    });
    log('STEP', 'snapshotFormFields', 'fields=' + fields.length + ' skipped=' + skipped);
    return fields;
  }

  /*
   * Address normalization: case-fold, strip punctuation, collapse whitespace,
   * and unify unit designators. Never fuzzy on the house number — that is the
   * one token that decides which property this is (history.md D-10).
   */
  var UNIT_WORDS = /\b(apt|apartment|unit|ste|suite|no|#)\b\.?/g;

  function normalizeAddress(address) {
    return String(address == null ? '' : address)
      .toLowerCase()
      .replace(UNIT_WORDS, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function houseNumber(address) {
    var match = String(address == null ? '' : address).trim().match(/^(\d+[a-z]?)\b/i);
    return match ? match[1].toLowerCase() : '';
  }

  function normalizeId(value) {
    return String(value == null ? '' : value)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  /*
   * Finds the single row for an order. Id match wins; address is the fallback
   * and must agree on the house number. Returns null rather than guessing when
   * more than one row matches — ambiguity is a STUCK, not a coin flip.
   */
  function findOrderRow(rows, criteria) {
    criteria = criteria || {};
    var list = toArray(rows);
    var idKey = criteria.idKey || 'order_id';
    var addressKey = criteria.addressKey || 'address';
    var wantedId = normalizeId(criteria.orderId);
    var wantedAddress = criteria.address ? normalizeAddress(criteria.address) : '';
    var wantedNumber = criteria.address ? houseNumber(criteria.address) : '';

    var matches = [];
    if (wantedId) {
      matches = list.filter(function (row) {
        return normalizeId(row && row[idKey]) === wantedId;
      });
    }
    if (!matches.length && wantedAddress) {
      matches = list.filter(function (row) {
        return normalizeAddress(row && row[addressKey]) === wantedAddress;
      });
      if (!matches.length && wantedNumber) {
        matches = list.filter(function (row) {
          var rowAddress = row && row[addressKey];
          if (houseNumber(rowAddress) !== wantedNumber) return false;
          return normalizeAddress(rowAddress).indexOf(wantedAddress.split(' ').slice(1).join(' ')) !== -1;
        });
      }
    }

    if (matches.length === 1) {
      log('STEP', 'findOrderRow matched', 'by=' + (wantedId ? 'id' : 'address'));
      return matches[0];
    }
    if (matches.length > 1) {
      log('STUCK', 'findOrderRow ambiguous', 'matches=' + matches.length);
      return null;
    }
    log('STEP', 'findOrderRow no match', 'hasId=' + !!wantedId + ' hasAddress=' + !!wantedAddress);
    return null;
  }

  /*
   * Compares a snapshot against intended values. Read-only: reports, never writes.
   * Returns {changed[], unchanged[], missing[]} so /sync can decide whether a
   * write is a no-op before touching the portal.
   */
  function diffFields(snapshot, intended) {
    var fields = toArray(snapshot);
    var byName = {};
    fields.forEach(function (field) {
      if (!field) return;
      if (field.name) byName[field.name] = field;
      if (field.id) byName[field.id] = field;
    });
    var changed = [];
    var unchanged = [];
    var missing = [];
    Object.keys(intended || {}).forEach(function (key) {
      var field = byName[key];
      if (!field) {
        missing.push({ key: key, intended: intended[key] });
        return;
      }
      var current = field.value == null ? '' : String(field.value).trim();
      var wanted = intended[key] == null ? '' : String(intended[key]).trim();
      if (current === wanted) unchanged.push({ key: key, value: current });
      else changed.push({ key: key, from: current, to: wanted });
    });
    log('STEP', 'diffFields', 'changed=' + changed.length + ' unchanged=' + unchanged.length + ' missing=' + missing.length);
    return { changed: changed, unchanged: unchanged, missing: missing };
  }

  /* Counts rows for the trace without dumping content. */
  function countRows(table) {
    var count = table && table.rows ? toArray(table.rows).length : 0;
    log('STEP', 'countRows', 'rows=' + count);
    return count;
  }

  var API = {
    VERSION: VERSION,
    tableToJson: tableToJson,
    pick: pick,
    snapshotFormFields: snapshotFormFields,
    normalizeAddress: normalizeAddress,
    houseNumber: houseNumber,
    findOrderRow: findOrderRow,
    diffFields: diffFields,
    countRows: countRows,
    log: log
  };

  root.AMCKitExtractors = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
