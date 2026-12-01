// Telefon ve panel tarafından ortak kullanılan ayarlar
var KPR_ONEK = 'kpr112-arastirma-';   // PeerJS kimlik öneki (oda kodunun önüne eklenir)
var KPR_PEER_AYAR = {
  debug: 1,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
};

function kprCsvIndir(dosyaAdi, satirlar) {
  var metin = satirlar.map(function (s) {
    return s.map(function (h) {
      if (h === null || h === undefined) return '';
      h = String(h);
      return /[;"\n]/.test(h) ? '"' + h.replace(/"/g, '""') + '"' : h;
    }).join(';');
  }).join('\r\n');
  // Excel (Türkçe) için BOM + noktalı virgül ayırıcı
  var blob = new Blob(['﻿' + metin], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = dosyaAdi;
  document.body.appendChild(a); a.click(); a.remove();
}

function kprSayi(x, basamak) {
  return (x === null || x === undefined || isNaN(x)) ? '' : x.toFixed(basamak).replace('.', ',');
}

function kprZamanDamgasi() {
  var d = new Date();
  function p(n) { return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
}
