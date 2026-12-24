#!/bin/bash
# Fabrique Mes-jeux.apk (Git Bash), avec les outils de E:\JM\Outils\Android. Avant une nouvelle version : augmenter V.
set -e
V=5; O=/e/JM/Outils/Android; cd "$(dirname "$0")"; P=$(cd .. && pwd); T=construction; K=$P/cle
[ -f "$K/catalogue.jks" ] || { echo "Cle de signature absente : $K/catalogue.jks"; exit 1; }
JH=$(echo $O/jdk/*/); export JAVA_HOME=$(cygpath -m "$JH"); export PATH="${JH}bin:$PATH"
BT=$(echo $O/build-tools/*/); AJ=$(cygpath -m "$(echo $O/platform/*/android.jar)")
rm -rf $T; mkdir -p $T/assets/page $T/classes $T/dex $T/gen
(cd "$P" && cp -r index.html style.css jeux.js qr.js catalogue.js manifest.webmanifest icones "$P/android/$T/assets/page/")
(cd "$P" && for f in $(find index.html style.css jeux.js qr.js catalogue.js manifest.webmanifest icones -type f); do echo "$(git hash-object "$f") $f"; done) > $T/assets/empreintes.txt; grep -q ' index.html$' $T/assets/empreintes.txt
"${BT}aapt2" compile --dir res -o $T/res.zip
"${BT}aapt2" link -o $T/base.apk -I "$AJ" --manifest AndroidManifest.xml --java $T/gen --min-sdk-version 26 --target-sdk-version 34 --version-code $V --version-name 1.$V $T/res.zip
javac -encoding UTF-8 -Xlint:-options -source 8 -target 8 -classpath "$AJ" -d $T/classes $(find src $T/gen -name '*.java')
java -cp "$(cygpath -m "${BT}lib/d8.jar")" com.android.tools.r8.D8 --release --min-api 26 --lib "$AJ" --output $T/dex $(find $T/classes -name '*.class')
(cd $T && "${JH}bin/jar" u0f base.apk -C dex classes.dex assets)
"${BT}zipalign" -f 4 $T/base.apk $T/aligne.apk
java -jar "$(cygpath -m "${BT}lib/apksigner.jar")" sign --ks "$(cygpath -m "$K/catalogue.jks")" --ks-pass "file:$(cygpath -m "$K/motdepasse.txt")" --out ../Mes-jeux.apk $T/aligne.apk
rm -f ../Mes-jeux.apk.idsig; ls -la ../Mes-jeux.apk
