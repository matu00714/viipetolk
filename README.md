# Viipetõlk

Eesti viipekeele tuvastaja telefoni kaameraga: https://matu00714.github.io/viipetolk/

Äpp tunneb ära viiped, mis talle on õpetatud: kaamera ees, videofailidest või puudutusega parandades. Videot ei saadeta ega salvestata, alles jääb ainult käte liikumine.

## Paljude videote õpetamine

1. Ava äpp arvutis (Chrome või Safari) ja vali **Õpeta > Vali videofailid**. Kõik failid võib valida korraga.
2. Failinimi on viipe tähendus: `aitäh.webm`. Sama viipe teine näide: `aitäh_2.webm`.
3. Kui failinimed on numbrid, lisa samasse valikusse tabel (.csv), kus igal real on `failinimi;sõna`.
4. Katkestamisel vali samad failid uuesti, valmis videod jäetakse vahele.
5. **Salvesta viiped faili** ja ava fail telefonis nupuga **Ava viipefail**.

Et viiped oleksid kohe olemas kõigil, asenda selle repositooriumi fail `viiped.json` salvestatud failiga. Tee seda ainult videotega, mille autorilt on selleks luba.

## Kui täpne see on?

Mõõdetud Ameerika viipekeele salvestustel (WLASL), kus viipleja on enamasti teine inimene kui õpetaja. Iga viipe kohta kolm näidet:

| | Õige esimesena | Õige kolme esimese seas |
|---|---|---|
| 17 viibet | 59% | 77% |
| 95 viibet | 43% | 66% |
| 95 viibet, lisaks 787 muud | 35% | 58% |

Kolme viibega jätkuvas jadas leidis äpp õigesti umbes pooled viiped. Eesti viipekeelega ja sama inimesega, kes õpetas, ei ole seda mõõdetud. Näoilmet ja suu liikumist äpp ei arvesta.

## Terviklaused

Ilma serverita näitab äpp viipeid sõnadena järjest. Terviklausete jaoks:

1. Loo Claude API võti aadressil platform.claude.com ja sea kulupiir. Kasutus on tasuline.
2. Loo dash.cloudflare.com all Worker ja asenda selle kood failiga `lausete-server/worker.js`.
3. Lisa Workeri saladused `ANTHROPIC_API_KEY` (sinu võti) ja `KOOD` (enda valitud pikk kood).
4. Äpis **Õpeta > Lausete tegemine**: sisesta Workeri aadress ja sama kood.

API võtit ära pane kunagi äppi ega siia repositooriumi.

## Failid

- `core.js` viibete võrdlemine, `tuvasti.js` sama eraldi lõimes, `app.js` ja `index.html` kasutajaliides
- `mp/` MediaPipe Holistic (Google, Apache 2.0)
