/**
 * Pluggable Sandbox Runtime Bridge.
 * Generates the in-iframe bootstrap script providing:
 * 1. window.atomsDB (Cloud DB SDK connected to /api/apps/[projectId]/data/[collection])
 * 2. QA Runtime Error Trap (ErrorBoundary + window.onerror + unhandledrejection)
 * 3. Visual Editor Element Inspector (hover highlight, React Fiber component detection, click selection)
 *
 * Extensibility: future platform capabilities (atomsAuth, atomsAI, stripe) register here.
 */
export function buildRuntimeBridgeScript(projectId: string, interactiveInspector: boolean): string {
  return `
(function() {
  var PROJECT_ID = ${JSON.stringify(projectId)};
  var INSPECT_ENABLED = false;
  var INTERACTIVE_ALLOWED = ${interactiveInspector ? 'true' : 'false'};

  function postToParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(Object.assign({ __atoms: true }, payload), '*');
      }
    } catch (e) {}
  }

  // ==================== 1. Mini Atoms Cloud DB SDK ====================
  function dbRequest(collection, method, body, recordId) {
    var safeCol = encodeURIComponent(String(collection || 'default'));
    var base = '/api/apps/' + encodeURIComponent(PROJECT_ID) + '/data/' + safeCol;
    var url = recordId ? (base + '/' + encodeURIComponent(recordId)) : base;
    return fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined
    }).then(function(res) {
      if (!res.ok) {
        return res.text().then(function(t) {
          throw new Error('atomsDB error (' + res.status + '): ' + t);
        });
      }
      return res.json();
    }).then(function(data) {
      if (method !== 'GET') {
        postToParent({ type: 'DB_MUTATED', collection: collection });
      }
      return data;
    });
  }

  window.atomsDB = {
    list: function(collection) {
      return dbRequest(collection, 'GET').then(function(r) { return r.records || []; });
    },
    create: function(collection, data) {
      return dbRequest(collection, 'POST', { data: data }).then(function(r) { return r.record; });
    },
    update: function(collection, id, patch) {
      return dbRequest(collection, 'PATCH', { data: patch }, id).then(function(r) { return r.record; });
    },
    remove: function(collection, id) {
      return dbRequest(collection, 'DELETE', undefined, id);
    }
  };

  // ==================== 1b. Monitor Browser localStorage Writes ====================
  try {
    var origSetItem = Storage.prototype.setItem;
    var origRemoveItem = Storage.prototype.removeItem;
    var origClear = Storage.prototype.clear;
    Storage.prototype.setItem = function(k, v) {
      origSetItem.call(this, k, v);
      if (this === window.localStorage) {
        postToParent({ type: 'STORAGE_MUTATED', kind: 'localStorage', key: String(k) });
      }
    };
    Storage.prototype.removeItem = function(k) {
      origRemoveItem.call(this, k);
      if (this === window.localStorage) {
        postToParent({ type: 'STORAGE_MUTATED', kind: 'localStorage', key: String(k) });
      }
    };
    Storage.prototype.clear = function() {
      origClear.call(this);
      if (this === window.localStorage) {
        postToParent({ type: 'STORAGE_MUTATED', kind: 'localStorage' });
      }
    };
  } catch (e) {}

  // ==================== 2. QA Runtime Error Trap ====================
  window.__ATOMS_REPORT_ERROR__ = function(err, phase) {
    var message = (err && err.message) ? String(err.message) : String(err || 'Unknown runtime error');
    var stack = (err && err.stack) ? String(err.stack).slice(0, 1200) : '';
    postToParent({
      type: 'SANDBOX_ERROR',
      error: {
        phase: phase || 'runtime',
        message: message,
        stack: stack
      }
    });
  };

  window.addEventListener('error', function(event) {
    if (event.error) {
      window.__ATOMS_REPORT_ERROR__(event.error, 'runtime');
    } else if (event.message) {
      window.__ATOMS_REPORT_ERROR__({ message: event.message }, 'runtime');
    }
  });

  window.addEventListener('unhandledrejection', function(event) {
    window.__ATOMS_REPORT_ERROR__(event.reason || { message: 'Unhandled Promise Rejection' }, 'runtime');
  });

  // ==================== 3. Visual Editor Inspector ====================
  if (!INTERACTIVE_ALLOWED) return;

  var overlay = document.createElement('div');
  overlay.id = '__atoms_ve_overlay';
  overlay.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #4f46e5;background:rgba(79,70,229,0.08);border-radius:4px;display:none;transition:all 60ms ease;';

  var badge = document.createElement('div');
  badge.id = '__atoms_ve_badge';
  badge.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#4f46e5;color:#fff;font:600 11px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;padding:3px 7px;border-radius:4px;display:none;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.18);';

  var selectedEl = null;

  function ensureOverlayMounted() {
    if (!overlay.parentNode && document.body) {
      document.body.appendChild(overlay);
      document.body.appendChild(badge);
    }
  }

  function getReactComponentName(el) {
    var cur = el;
    while (cur) {
      var keys = Object.keys(cur);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf('__reactFiber$') === 0) {
          var fiber = cur[keys[i]];
          var hops = 0;
          while (fiber && hops < 25) {
            if (fiber.type && typeof fiber.type === 'function') {
              var name = fiber.type.displayName || fiber.type.name;
              if (name && name !== 'AtomsErrorBoundary' && name[0] === name[0].toUpperCase()) {
                return name;
              }
            }
            fiber = fiber.return;
            hops++;
          }
        }
      }
      cur = cur.parentElement;
    }
    return '';
  }

  function computeSelector(el) {
    var parts = [];
    var cur = el;
    var depth = 0;
    while (cur && cur.nodeType === 1 && cur !== document.body && depth < 5) {
      var tag = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift(tag + '#' + cur.id);
        break;
      }
      var idx = 1;
      var sib = cur.previousElementSibling;
      while (sib) {
        if (sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      parts.unshift(tag + (idx > 1 ? ':nth-of-type(' + idx + ')' : ''));
      cur = cur.parentElement;
      depth++;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }

  function positionOverlay(el) {
    ensureOverlayMounted();
    if (!el || el === document.body || el === document.documentElement) {
      overlay.style.display = 'none';
      badge.style.display = 'none';
      return;
    }
    var rect = el.getBoundingClientRect();
    overlay.style.display = 'block';
    overlay.style.left = rect.left + 'px';
    overlay.style.top = rect.top + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';

    var comp = getReactComponentName(el);
    var label = (comp ? comp + ' · ' : '') + '<' + el.tagName.toLowerCase() + '>';
    badge.textContent = label;
    badge.style.display = 'block';
    var topPos = rect.top - 24;
    if (topPos < 4) topPos = rect.bottom + 4;
    badge.style.left = Math.max(4, Math.min(rect.left, window.innerWidth - 180)) + 'px';
    badge.style.top = topPos + 'px';
  }

  document.addEventListener('mousemove', function(e) {
    if (!INSPECT_ENABLED) return;
    var target = e.target;
    if (!target || target === overlay || target === badge) return;
    positionOverlay(target);
  }, true);

  document.addEventListener('click', function(e) {
    if (!INSPECT_ENABLED) return;
    e.preventDefault();
    e.stopPropagation();
    var target = e.target;
    if (!target || target === overlay || target === badge) return;
    selectedEl = target;
    positionOverlay(target);

    var comp = getReactComponentName(target);
    var text = (target.innerText || target.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 160);
    var cls = typeof target.className === 'string' ? target.className.slice(0, 200) : '';
    var htmlSnippet = (target.outerHTML || '').slice(0, 320);

    postToParent({
      type: 'ELEMENT_SELECTED',
      element: {
        tagName: target.tagName,
        componentName: comp || undefined,
        textContent: text,
        className: cls,
        selector: computeSelector(target),
        outerHtmlSnippet: htmlSnippet
      }
    });
  }, true);

  window.addEventListener('message', function(event) {
    var data = event.data;
    if (!data || !data.__atoms) return;
    if (data.type === 'SET_INSPECT_MODE') {
      INSPECT_ENABLED = !!data.enabled;
      document.documentElement.style.cursor = INSPECT_ENABLED ? 'crosshair' : '';
      if (!INSPECT_ENABLED) {
        overlay.style.display = 'none';
        badge.style.display = 'none';
      }
    } else if (data.type === 'PREVIEW_TEXT_PATCH' && selectedEl) {
      if (selectedEl.childNodes.length === 1 && selectedEl.childNodes[0].nodeType === 3) {
        selectedEl.childNodes[0].nodeValue = data.newText;
      } else if (selectedEl.innerText !== undefined) {
        selectedEl.innerText = data.newText;
      }
      positionOverlay(selectedEl);
    } else if (data.type === 'CLEAR_SELECTION') {
      selectedEl = null;
      overlay.style.display = 'none';
      badge.style.display = 'none';
    }
  });
})();
`;
}
