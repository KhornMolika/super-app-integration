// QA WebView mini app: calls each Super App bridge feature (window.FSASuperApp)
// and lists the answers, so a tester can check capabilities and consent prompts.
(function () {
  var log = document.getElementById('log');
  var bridgeLine = document.getElementById('bridge');

  function show(label, ok, value) {
    var li = document.createElement('li');
    li.className = ok ? 'ok' : 'err';
    var text = typeof value === 'string' ? value : JSON.stringify(value);
    li.textContent = label + ': ' + (ok ? '' : 'failed, ') + text;
    log.insertBefore(li, log.firstChild);
  }

  function bridge() {
    return window.FSASuperApp;
  }

  function ready() {
    if (bridge()) {
      bridgeLine.textContent = 'Running inside the Super App (bridge ' + bridge().sdkVersion + ').';
      bridgeLine.className = 'ok';
    } else {
      bridgeLine.textContent = 'Not inside the Super App: open this page from the mini app tile to use the buttons.';
      bridgeLine.className = 'err';
    }
  }
  window.addEventListener('FSASuperAppBridgeReady', ready);
  setTimeout(ready, 1500);

  var calls = {
    profile: function (b) { return b.getUserProfile(); },
    token: function (b) {
      return b.getAuthToken().then(function (r) {
        var t = (r && (r.token || r.accessToken)) || r;
        return typeof t === 'string' ? 'received, ' + t.length + ' characters' : t;
      });
    },
    location: function (b) { return b.getLocation(); },
    qr: function (b) { return b.scanQRCode(); },
    photo: function (b) {
      return b.takePhoto().then(function (r) {
        return r && r.base64 ? 'photo received, ' + r.base64.length + ' characters' : r;
      });
    },
    biometric: function (b) { return b.authenticateBiometric('Confirm it is you for the QA test'); },
    storage: function (b) {
      var value = 'qa-' + Date.now();
      return b.setSecureStorage('qa-key', value)
        .then(function () { return b.getSecureStorage('qa-key'); })
        .then(function (read) { return read === value ? 'saved and read back' : 'read back ' + read; });
    },
    close: function (b) { b.close(); return Promise.resolve('closing'); }
  };

  document.querySelectorAll('button[data-call]').forEach(function (button) {
    button.addEventListener('click', function () {
      var name = button.getAttribute('data-call');
      var label = button.textContent;
      var b = bridge();
      if (!b) { show(label, false, 'no Super App bridge here'); return; }
      calls[name](b).then(
        function (value) { show(label, true, value == null ? 'done' : value); },
        function (error) { show(label, false, (error && (error.message || error.code)) || error); }
      );
    });
  });
})();
