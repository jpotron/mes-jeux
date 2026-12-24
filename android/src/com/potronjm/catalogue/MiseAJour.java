package com.potronjm.catalogue;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.*;

/**
 * Garde la page à jour sans refaire l'APK. La page part des fichiers contenus dans l'application ; à l'ouverture, on compare avec le dépôt GitHub
 * et on ne télécharge que ce qui a changé. Chaque fichier est contrôlé par son empreinte, et une version n'est adoptée que complète.
 * L'adresse interne de la page ne change pas : ce que la personne a enregistré est conservé. (Même fichier dans Zibo et dans le catalogue.)
 */
class MiseAJour {
  interface Source { InputStream ouvrir(String chemin) throws IOException; }
  static final Pattern UTILE = Pattern.compile("[\\w-]+\\.(html|css|js|mjs|json|webmanifest)|(?!android/|app-android/|outils/|captures/)[\\w-]+/[\\w./-]+");
  static final Pattern BLOC = Pattern.compile("\"path\"\\s*:\\s*\"([^\"]+)\"\\s*,\\s*\"mode\"\\s*:\\s*\"\\d+\"\\s*,\\s*\"type\"\\s*:\\s*\"blob\"\\s*,\\s*\"sha\"\\s*:\\s*\"([0-9a-f]{40})\"\\s*,\\s*\"size\"\\s*:\\s*(\\d+)");
  String git = "https://github.com/", api = "https://api.github.com/repos/", brut = "https://raw.githubusercontent.com/";

  final String depot, tampon; final File dossier, objets, liste; final Source source;
  final Map<String, String> origine = new HashMap<>();
  volatile Map<String, String> actif, pret; volatile boolean nouveau; String commit = "";

  /** tampon : change à chaque installation de l'APK ; les fichiers téléchargés pour l'APK précédent sont alors oubliés. */
  MiseAJour(String depot, File dossier, String tampon, InputStream empreintes, Source source) throws IOException {
    this.depot = depot; this.dossier = dossier; this.tampon = tampon; this.source = source; objets = new File(dossier, "objets"); liste = new File(dossier, "liste.txt"); objets.mkdirs();
    for (String l : texte(empreintes).split("\n")) if (l.length() > 41) origine.put(l.substring(41).trim(), l.substring(0, 40));
    actif = origine;
    try {
      String[] l = texte(new FileInputStream(liste)).split("\n"); Map<String, String> m = new HashMap<>();
      if (l[0].equals(tampon)) { for (int i = 2; i < l.length; i++) m.put(l[i].substring(41), l[i].substring(0, 40)); if (complet(m)) { actif = m; commit = l[1]; } }
    } catch (IOException | RuntimeException e) { /* première ouverture */ }
    File[] f = objets.listFiles(); if (f != null) for (File o : f) if (!actif.containsValue(o.getName())) o.delete();
  }

  boolean ici(String chemin, String sha) { return sha.equals(origine.get(chemin)) || new File(objets, sha).isFile(); }
  boolean complet(Map<String, String> m) { if (!m.containsKey("index.html")) return false; for (Map.Entry<String, String> e : m.entrySet()) if (!ici(e.getKey(), e.getValue())) return false; return true; }

  InputStream ouvrir(String chemin) throws IOException {
    String sha = actif.get(chemin); if (sha == null) throw new FileNotFoundException(chemin);
    return sha.equals(origine.get(chemin)) ? source.ouvrir(chemin) : new FileInputStream(new File(objets, sha));
  }

  /** Cherche et télécharge une version plus récente. Vrai si elle est prête : activer() la met alors en service, sinon elle le sera à la prochaine ouverture. */
  synchronized boolean verifier(long plafond) {
    try {
      Matcher t = Pattern.compile("([0-9a-f]{40}) HEAD").matcher(texte(lire(git + depot + ".git/info/refs?service=git-upload-pack")));
      if (!t.find()) return false; String c = t.group(1); if (c.equals(commit)) return pret != null;
      String arbre = texte(lire(api + depot + "/git/trees/" + c + "?recursive=1")); if (!Pattern.compile("\"truncated\"\\s*:\\s*false").matcher(arbre).find()) return false;
      Map<String, String> m = new TreeMap<>(); List<String> manque = new ArrayList<>(); long poids = 0;
      for (Matcher b = BLOC.matcher(arbre); b.find(); ) if (UTILE.matcher(b.group(1)).matches() && !b.group(1).contains("..")) { m.put(b.group(1), b.group(2)); if (!ici(b.group(1), b.group(2))) { manque.add(b.group(1)); poids += Long.parseLong(b.group(3)); } }
      if (!m.containsKey("index.html") || poids > plafond) return false;
      nouveau = !m.equals(actif);
      for (String f : manque) telecharger(brut + depot + "/" + c + "/" + f, m.get(f));
      if (!complet(m)) return false;
      StringBuilder s = new StringBuilder(tampon + "\n" + c + "\n"); for (Map.Entry<String, String> e : m.entrySet()) s.append(e.getValue()).append(' ').append(e.getKey()).append('\n');
      File p = new File(dossier, "liste.tmp"); try (FileOutputStream o = new FileOutputStream(p)) { o.write(s.toString().getBytes("UTF-8")); o.getFD().sync(); }
      if (!p.renameTo(liste)) return false;
      commit = c; pret = nouveau ? m : null; return nouveau;
    } catch (Exception e) { return false; }   // pas de réseau : la version présente continue de servir
  }
  void activer() { if (pret != null) { actif = pret; pret = null; } nouveau = false; }

  void telecharger(String url, String sha) throws Exception {
    File p = File.createTempFile("tele", null, dossier);
    try {
      MessageDigest d = MessageDigest.getInstance("SHA-1"); long n = 0; byte[] t = new byte[65536];
      try (InputStream i = lire(url); FileOutputStream o = new FileOutputStream(p)) { for (int k; (k = i.read(t)) > 0; n += k) o.write(t, 0, k); o.getFD().sync(); }
      d.update(("blob " + n + "\0").getBytes("UTF-8")); try (InputStream i = new FileInputStream(p)) { for (int k; (k = i.read(t)) > 0; ) d.update(t, 0, k); }
      StringBuilder h = new StringBuilder(); for (byte b : d.digest()) h.append(String.format("%02x", b));
      if (!h.toString().equals(sha) || !p.renameTo(new File(objets, sha))) throw new IOException("fichier incorrect : " + url);
    } finally { p.delete(); }
  }

  static InputStream lire(String url) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); c.setConnectTimeout(6000); c.setReadTimeout(20000); c.setUseCaches(false); c.setRequestProperty("User-Agent", "MesJeux");
    if (c.getResponseCode() != 200) { c.disconnect(); throw new IOException("HTTP " + c.getResponseCode()); } return c.getInputStream();
  }
  static String texte(InputStream e) throws IOException { try (InputStream i = e) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] t = new byte[16384]; for (int n; (n = i.read(t)) > 0; ) o.write(t, 0, n); return o.toString("UTF-8"); } }
}
