package com.potronjm.catalogue;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Affiche le catalogue (contenu dans l'application) et fait ce qu'une page web ne peut pas faire : voir, installer et ouvrir des applications. */
public class Catalogue extends Activity {
  static final String HOTE = "appassets.androidplatform.net", ACTION = "com.potronjm.catalogue.INSTALLATION";
  static final Map<String, String> TYPES = new HashMap<>();
  static { String[] t = { "html", "text/html", "js", "text/javascript", "css", "text/css", "webmanifest", "application/manifest+json", "png", "image/png", "webp", "image/webp" }; for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]); }
  final ExecutorService fil = Executors.newCachedThreadPool();
  final Set<String> annules = ConcurrentHashMap.newKeySet();
  final Handler horloge = new Handler(Looper.getMainLooper());
  WebView vue; boolean devant, charge, lance; long quitte; Intent aConfirmer; MiseAJour maj;

  final BroadcastReceiver suivi = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { resultat(i); } };

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    // Une installation interrompue (application fermée) laisse un brouillon : on le jette.
    if (b == null) fil.execute(() -> { PackageInstaller p = getPackageManager().getPackageInstaller(); for (PackageInstaller.SessionInfo s : p.getMySessions()) if (!s.isActive()) try { p.abandonSession(s.getSessionId()); } catch (Exception e) { } });
    if (Build.VERSION.SDK_INT >= 33) registerReceiver(suivi, new IntentFilter(ACTION), RECEIVER_NOT_EXPORTED); else registerReceiver(suivi, new IntentFilter(ACTION));
    vue = new WebView(this); vue.setBackgroundColor(0xff14121f); setContentView(vue);
    WebSettings s = vue.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    vue.addJavascriptInterface(new Pont(), "Android");
    vue.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOTE.equals(r.getUrl().getHost()) ? fichier(r.getUrl().getPath()) : null; }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOTE.equals(r.getUrl().getHost()); }
      @Override public void onPageFinished(WebView v, String u) { charge = true; }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    try {
      String t = "" + getPackageManager().getPackageInfo(getPackageName(), 0).lastUpdateTime;
      maj = new MiseAJour("jpotron/mes-jeux", new java.io.File(getNoBackupFilesDir(), "maj"), t, getAssets().open("empreintes.txt"), c -> getAssets().open("page/" + c));
    } catch (Exception e) { maj = null; }   // la copie contenue dans l'application suffit
    demarrer();
  }

  /** Au plus 3 s d'attente (8 s si une nouvelle version arrive), puis la page s'ouvre ; une mise à jour plus longue servira à la prochaine ouverture. */
  void demarrer() {
    horloge.postDelayed(() -> { if (maj == null || !maj.nouveau) lancer(false); }, 3000); horloge.postDelayed(() -> lancer(false), 8000);
    new Thread(() -> { boolean n = maj != null && maj.verifier(plafond()); runOnUiThread(() -> lancer(n)); }).start();
  }
  void lancer(boolean maJour) { if (lance || isDestroyed()) return; lance = true; if (maJour) maj.activer(); vue.loadUrl("https://" + HOTE + "/index.html"); }
  long plafond() { try { return getSystemService(android.net.ConnectivityManager.class).isActiveNetworkMetered() ? 20000000L : Long.MAX_VALUE; } catch (Exception e) { return 20000000L; } }

  WebResourceResponse fichier(String chemin) {
    Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-cache");
    try {
      String c = chemin.substring(1); if (c.isEmpty()) c = "index.html";
      if (c.startsWith("icone-appli/")) return new WebResourceResponse("image/png", null, 200, "OK", h, new ByteArrayInputStream(dessiner(c.substring(12), 132)));
      return new WebResourceResponse(TYPES.get(c.substring(c.lastIndexOf('.') + 1)), "utf-8", 200, "OK", h, maj == null ? getAssets().open("page/" + c) : maj.ouvrir(c));
    } catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Absent", h, new ByteArrayInputStream(new byte[0])); }
  }

  byte[] dessiner(String appli, int n) throws Exception {
    Drawable d = getPackageManager().getApplicationIcon(appli); Bitmap m = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
    d.setBounds(0, 0, n, n); d.draw(new Canvas(m)); ByteArrayOutputStream o = new ByteArrayOutputStream(); m.compress(Bitmap.CompressFormat.PNG, 100, o); return o.toByteArray();
  }

  /** Envoie un message à la page : dire("avance", id, "recu", 12, …). */
  void dire(String type, String id, Object... reste) {
    try {
      JSONObject m = new JSONObject().put("type", type).put("id", id); for (int i = 0; i < reste.length; i += 2) m.put((String) reste[i], reste[i + 1]);
      String js = "window.natif&&natif(" + m.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")";
      runOnUiThread(() -> { if (!isDestroyed()) vue.evaluateJavascript(js, null); });
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  static HttpURLConnection connecter(String url) throws IOException {
    if (!url.startsWith("https://")) throw new IOException("https obligatoire");
    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); c.setConnectTimeout(20000); c.setReadTimeout(30000); c.setRequestProperty("User-Agent", "MesJeux/1"); c.setRequestProperty("Accept-Encoding", "identity"); return c;
  }

  /** Télécharge l'APK droit dans une session d'installation, sans fichier intermédiaire, puis demande la confirmation d'Android. */
  void telecharger(String url, String id, String nom) {
    PackageInstaller pi = getPackageManager().getPackageInstaller(); int no = -1; HttpURLConnection c = null; String code = "reseau"; boolean remis = false;
    try {
      c = connecter(url); int statut = c.getResponseCode();
      if (statut >= 400 && statut < 500) { code = "absent"; throw new IOException("HTTP " + statut); }
      if (statut != 200) throw new IOException("HTTP " + statut);
      long total = c.getContentLengthLong(), recu = 0, dernier = 0;
      PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); p.setAppLabel(nom); if (total > 0) p.setSize(total);
      code = "place"; no = pi.createSession(p); code = "reseau";
      try (PackageInstaller.Session s = pi.openSession(no)) {
        try (InputStream e = new BufferedInputStream(c.getInputStream(), 65536); OutputStream o = s.openWrite("jeu.apk", 0, total > 0 ? total : -1)) {
          byte[] t = new byte[65536]; e.mark(4); if (e.read() != 'P' || e.read() != 'K') { code = "format"; throw new IOException("pas un APK"); } e.reset();
          for (int n; (n = e.read(t)) > 0; ) {
            if (annules.remove(id)) { code = "annule"; throw new IOException("annulé"); }
            o.write(t, 0, n); recu += n; long m = SystemClock.elapsedRealtime(); if (m - dernier > 150) { dernier = m; dire("avance", id, "recu", recu, "total", total); }
          }
          if (total > 0 && recu != total) throw new IOException("incomplet");
          s.fsync(o);
        }
        if (annules.remove(id)) { code = "annule"; throw new IOException("annulé"); }
        code = "echec"; dire("confirmer", id);
        Intent i = new Intent(ACTION).setPackage(getPackageName()).putExtra("jeu", id);
        s.commit(PendingIntent.getBroadcast(this, no, i, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender()); remis = true;
      }
    } catch (Exception e) {
      String m = String.valueOf(e.getMessage()); if (m.contains("ENOSPC") || m.contains("space")) code = "place";
      dire("erreur", id, "code", code);
    } finally {
      if (!remis && no >= 0) try { pi.abandonSession(no); } catch (Exception e) { }
      if (c != null) c.disconnect(); annules.remove(id);
      runOnUiThread(() -> getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
    }
  }

  @SuppressWarnings("deprecation") void resultat(Intent i) {
    String id = i.getStringExtra("jeu"); int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { aConfirmer = i.getParcelableExtra(Intent.EXTRA_INTENT); if (devant) confirmer(); return; }
    if (s == PackageInstaller.STATUS_SUCCESS) { dire("installe", id, "appli", i.getStringExtra(PackageInstaller.EXTRA_PACKAGE_NAME)); return; }
    dire("erreur", id, "code", s == PackageInstaller.STATUS_FAILURE_ABORTED ? "annule" : s == PackageInstaller.STATUS_FAILURE_STORAGE ? "place" : s == PackageInstaller.STATUS_FAILURE_CONFLICT ? "conflit"
      : s == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ? "incompatible" : s == PackageInstaller.STATUS_FAILURE_BLOCKED ? "bloque" : s == PackageInstaller.STATUS_FAILURE_INVALID ? "invalide" : "echec");
  }
  void confirmer() { Intent i = aConfirmer; aConfirmer = null; if (i != null) lancer(i); }
  boolean lancer(Intent i) { try { startActivity(i); return true; } catch (Exception e) { return false; } }

  /** Fonctions offertes à la page (window.Android). La page est locale : aucun site n'y a accès. */
  class Pont {
    @JavascriptInterface public String etat(String applis) throws JSONException {
      JSONArray a = new JSONArray(applis); JSONObject r = new JSONObject();
      for (int i = 0; i < a.length(); i++) if (getPackageManager().getLaunchIntentForPackage(a.getString(i)) != null) r.put(a.getString(i), true);
      return r.toString();
    }
    @JavascriptInterface public boolean ouvrir(String appli) { Intent i = getPackageManager().getLaunchIntentForPackage(appli); return i != null && lancer(i); }
    @JavascriptInterface public boolean navigateur(String url) { return url.startsWith("https://") && lancer(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE)); }
    @JavascriptInterface public boolean partager(String nom, String url) {
      return url.startsWith("https://") && lancer(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, nom).putExtra(Intent.EXTRA_TEXT, nom + " : " + url), "Partager " + nom));
    }
    @JavascriptInterface public boolean boutique(String appli) { return lancer(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + Uri.encode(appli)))) || navigateur("https://play.google.com/store/apps/details?id=" + Uri.encode(appli)); }
    @JavascriptInterface public boolean peutInstaller() { return getPackageManager().canRequestPackageInstalls(); }
    @JavascriptInterface public void autoriser() { lancer(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); }
    @JavascriptInterface public void installer(String url, String id, String nom) { annules.remove(id); runOnUiThread(() -> getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)); fil.execute(() -> telecharger(url, id, nom)); }
    @JavascriptInterface public void annuler(String id) { annules.add(id); }
    @JavascriptInterface public String icone(String appli) { try { return "data:image/png;base64," + Base64.encodeToString(dessiner(appli, 192), Base64.NO_WRAP); } catch (Exception e) { return ""; } }
    @JavascriptInterface public void applis() {
      fil.execute(() -> {
        PackageManager pm = getPackageManager(); List<JSONObject> l = new ArrayList<>(); Set<String> vus = new HashSet<>(); vus.add(getPackageName());
        try {
          for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            ApplicationInfo a = r.activityInfo.applicationInfo; if (vus.add(a.packageName)) l.add(new JSONObject().put("nom", String.valueOf(a.loadLabel(pm))).put("appli", a.packageName).put("jeu", a.category == ApplicationInfo.CATEGORY_GAME));
          }
        } catch (JSONException e) { throw new IllegalStateException(e); }
        java.text.Collator t = java.text.Collator.getInstance(Locale.FRENCH);
        l.sort((x, y) -> x.optBoolean("jeu") != y.optBoolean("jeu") ? (x.optBoolean("jeu") ? -1 : 1) : t.compare(x.optString("nom"), y.optString("nom")));
        dire("applis", "", "liste", new JSONArray(l));
      });
    }
    /** Empreinte et date d'installation des applications données, pour savoir si un APK plus récent est en ligne. */
    @JavascriptInterface public void versions(String applis) {
      fil.execute(() -> {
        JSONObject r = new JSONObject(); SharedPreferences m = getSharedPreferences("empreintes", 0);
        try {
          JSONArray a = new JSONArray(applis);
          for (int i = 0; i < a.length(); i++) try {
            PackageInfo p = getPackageManager().getPackageInfo(a.getString(i), 0); String cle = p.packageName, date = p.lastUpdateTime + ":", v = m.getString(cle, "");
            if (!v.startsWith(date)) {
              java.security.MessageDigest d = java.security.MessageDigest.getInstance("SHA-256"); byte[] t = new byte[131072];
              try (InputStream e = new FileInputStream(p.applicationInfo.sourceDir)) { for (int n; (n = e.read(t)) > 0; ) d.update(t, 0, n); }
              StringBuilder h = new StringBuilder(date); for (byte b : d.digest()) h.append(String.format("%02x", b)); v = h.toString(); m.edit().putString(cle, v).apply();
            }
            r.put(cle, new JSONObject().put("date", p.lastUpdateTime).put("sha", v.substring(date.length())));
          } catch (Exception e) { /* absente ou illisible : pas de proposition */ }
          dire("versions", "", "liste", r);
        } catch (JSONException e) { throw new IllegalStateException(e); }
      });
    }
    /** Lit une petite page ou image (2 Mo au plus), pour remplir la fiche d'un jeu. */
    @JavascriptInterface public void lire(String url, String id) {
      fil.execute(() -> {
        HttpURLConnection c = null;
        try {
          c = connecter(url); if (c.getResponseCode() != 200) throw new IOException(); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] t = new byte[16384];
          try (InputStream e = c.getInputStream()) { for (int n; (n = e.read(t)) > 0; ) { o.write(t, 0, n); if (o.size() > 2000000) throw new IOException(); } }
          String m = c.getContentType(); dire("lu", id, "url", c.getURL().toString(), "mime", m == null ? "" : m.split(";")[0].trim(), "b64", Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP));
        } catch (Exception e) { dire("lu", id); } finally { if (c != null) c.disconnect(); }
      });
    }
  }

  @Override protected void onResume() { super.onResume(); devant = true; vue.onResume(); if (aConfirmer != null) confirmer(); else if (charge) dire("retour-ecran", "");
    if (lance && maj != null && quitte > 0 && SystemClock.elapsedRealtime() - quitte > 600000) { quitte = 0; fil.execute(() -> { if (maj.verifier(plafond())) { maj.activer(); dire("page-neuve", ""); } }); }
  }
  @Override protected void onPause() { devant = false; quitte = SystemClock.elapsedRealtime(); super.onPause(); }
  @Override public void onBackPressed() { vue.evaluateJavascript("window.retour?retour():false", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
  @Override protected void onDestroy() { horloge.removeCallbacksAndMessages(null); unregisterReceiver(suivi); fil.shutdownNow(); vue.destroy(); super.onDestroy(); }
}
