/*
 * KPR bası ölçüm algoritması
 * --------------------------------------------------------------
 * Girdi : telefonun ivmeölçerinden gelen ham değerler
 *         (accelerationIncludingGravity, m/s²) ve zaman (saniye).
 * Çıktı : her bası için hız (bası/dk) ve derinlik (cm).
 *
 * Yöntem (kısaca):
 *  1) Yerçekimi yönü yavaş bir filtreyle bulunur. Böylece telefon
 *     hangi açıyla tutulursa tutulsun "yukarı-aşağı" ivme hesaplanır.
 *  2) Basının en alt noktasında yukarı yönlü ivme en büyük olur.
 *     Bu tepeler bulunarak bası sayılır ve hız hesaplanır.
 *  3) İki tepe arasındaki ivme iki kez integre edilir (ivme -> hız ->
 *     yol). Her bası döngüsünde göğüs başladığı yere döndüğü için
 *     sapma (drift) her döngüde sıfırlanır. Derinlik = en üst - en alt.
 *
 * ÖNEMLİ: Derinlik değeri, pilot çalışmada Resusci Anne ile
 * karşılaştırılıp doğrulanmadan bilimsel sonuç olarak kullanılmamalı.
 * Gerekirse "kalibrasyon" katsayısı ile düzeltilir.
 */
(function (kok) {
  'use strict';

  function medyan(dizi) {
    if (!dizi.length) return null;
    var s = dizi.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function KPROlcer(secenekler) {
    secenekler = secenekler || {};
    this.onBasi = secenekler.onBasi || function () {};
    this.kalibrasyon = secenekler.kalibrasyon || 1.0;
    this.minAralik = 0.3;   // sn  (en fazla 200 bası/dk)
    this.maxAralik = 2.0;   // sn  (bundan uzun ara = duraklama)
    this.sifirla();
  }

  KPROlcer.prototype.sifirla = function () {
    this.g = null;              // yerçekimi tahmini [x,y,z]
    this.sonT = null;
    this.tampon = [];           // {t, a}  son birkaç saniye
    this.yumusak = [];          // gürültü azaltma penceresi
    this.yuksekte = false;
    this.tepeA = 0; this.tepeT = null;
    this.sonTepeT = null;
    this.tepeGecmisi = [];
    this.araliklar = [];
    this.basiSayisi = 0;
    this.baslangicT = null;
  };

  // Her sensör okumasında çağrılır. t: saniye
  KPROlcer.prototype.ekle = function (t, ax, ay, az) {
    if (ax == null || ay == null || az == null) return;
    if (this.baslangicT === null) this.baslangicT = t;
    var dt = this.sonT === null ? 0 : t - this.sonT;
    if (this.sonT !== null && (dt <= 0 || dt > 0.5)) {
      // zaman atladıysa (ekran kapandı vb.) baştan başla
      this.sonT = t; this.tampon = []; this.sonTepeT = null; this.yuksekte = false;
      return;
    }
    this.sonT = t;

    // 1) Yerçekimi yönü (zaman sabiti ~1 sn alçak geçiren filtre)
    if (this.g === null) {
      this.g = [ax, ay, az];
    } else {
      var alfa = dt / (1.0 + dt);
      this.g[0] += alfa * (ax - this.g[0]);
      this.g[1] += alfa * (ay - this.g[1]);
      this.g[2] += alfa * (az - this.g[2]);
    }
    var gb = Math.sqrt(this.g[0] * this.g[0] + this.g[1] * this.g[1] + this.g[2] * this.g[2]);
    if (gb < 1) return;
    // yukarı yönlü ivme (yerçekimi çıkarılmış)
    var a = (ax * this.g[0] + ay * this.g[1] + az * this.g[2]) / gb - gb;

    this.tampon.push({ t: t, a: a });
    while (this.tampon.length && this.tampon[0].t < t - 4) this.tampon.shift();

    // ilk 1 saniye filtre otursun diye tepe aranmaz
    if (t - this.baslangicT < 1.0) return;

    // 2) Tepe (basının en alt noktası) bulma
    this.yumusak.push(a);
    if (this.yumusak.length > 3) this.yumusak.shift();
    var as = this.yumusak.reduce(function (x, y) { return x + y; }, 0) / this.yumusak.length;

    var mt = medyan(this.tepeGecmisi);
    var esik = Math.max(1.0, mt ? 0.35 * mt : 0);
    if (!this.yuksekte) {
      if (as > esik) { this.yuksekte = true; this.tepeA = as; this.tepeT = t; }
    } else {
      if (as > this.tepeA) { this.tepeA = as; this.tepeT = t; }
      if (as < esik * 0.3) { this.yuksekte = false; this._tepe(this.tepeT, this.tepeA); }
    }
  };

  KPROlcer.prototype._tepe = function (T, A) {
    if (this.sonTepeT !== null && T - this.sonTepeT < this.minAralik) return;
    this.tepeGecmisi.push(A);
    if (this.tepeGecmisi.length > 8) this.tepeGecmisi.shift();
    this.basiSayisi++;

    if (this.sonTepeT === null || T - this.sonTepeT > this.maxAralik) {
      // duraklamadan sonraki ilk bası: henüz tam döngü yok
      this.araliklar = [];
      this.sonTepeT = T;
      this.onBasi({ t: T, no: this.basiSayisi, hiz: null, derinlik: null });
      return;
    }
    var aralik = T - this.sonTepeT;
    this.araliklar.push(aralik);
    if (this.araliklar.length > 4) this.araliklar.shift();
    var hiz = 60 / medyan(this.araliklar);
    var derinlik = this._derinlik(this.sonTepeT, T);
    this.sonTepeT = T;
    this.onBasi({ t: T, no: this.basiSayisi, hiz: hiz, derinlik: derinlik });
  };

  // 3) İki tepe arasında çift integral, döngü başına sapma düzeltme
  KPROlcer.prototype._derinlik = function (t0, t1) {
    var s = this.tampon.filter(function (o) { return o.t >= t0 && o.t <= t1; });
    var n = s.length;
    if (n < 5) return null;
    var i, ort = 0;
    for (i = 0; i < n; i++) ort += s[i].a;
    ort /= n;
    var v = [0];
    for (i = 1; i < n; i++) {
      v.push(v[i - 1] + 0.5 * ((s[i].a - ort) + (s[i - 1].a - ort)) * (s[i].t - s[i - 1].t));
    }
    var vort = v.reduce(function (x, y) { return x + y; }, 0) / n;
    for (i = 0; i < n; i++) v[i] -= vort;
    var x = [0];
    for (i = 1; i < n; i++) x.push(x[i - 1] + 0.5 * (v[i] + v[i - 1]) * (s[i].t - s[i - 1].t));
    var son = x[n - 1], sure = s[n - 1].t - s[0].t;
    var mn = Infinity, mx = -Infinity;
    for (i = 0; i < n; i++) {
      var xi = x[i] - son * (s[i].t - s[0].t) / sure;
      if (xi < mn) mn = xi;
      if (xi > mx) mx = xi;
    }
    return (mx - mn) * 100 * this.kalibrasyon; // cm
  };

  kok.KPROlcer = KPROlcer;
  if (typeof module !== 'undefined') module.exports = KPROlcer;
})(typeof window !== 'undefined' ? window : globalThis);
