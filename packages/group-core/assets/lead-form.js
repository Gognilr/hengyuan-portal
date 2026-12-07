(function () {
  'use strict';

  function hydrateForm(form) {
    var tokenUrl = form.getAttribute('data-token-url');
    if (!tokenUrl) return;
    fetch(tokenUrl, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || !data.ok) return;
        var tokenInput = form.querySelector('input[name="_group_lead_token"]');
        var idemInput = form.querySelector('input[name="idem_key"]');
        var tsInput = form.querySelector('input[name="form_ts"]');
        if (tokenInput) tokenInput.value = data.token || '';
        if (idemInput) idemInput.value = data.idem_key || '';
        if (tsInput) tsInput.value = String(data.form_ts || '');
        form.setAttribute('data-token-ready', '1');
      })
      .catch(function () {
        form.setAttribute('data-token-ready', 'error');
      });
  }

  function init() {
    var forms = document.querySelectorAll('form.js-group-lead-form');
    for (var i = 0; i < forms.length; i++) {
      hydrateForm(forms[i]);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
