# Prihlásenie a komunita: aktivácia na Verceli

Aplikácia používa Supabase Auth a PostgreSQL. Bez konfigurácie ďalej funguje miestny denník; prihlásenie a komunita sa zobrazia ako nepripojené. Žiadne účty ani spoločné aktivity nie sú simulované v produkcii.

## Produkčné nasadenie – 16. 10. 2026

| Súčasť | Overený stav |
| --- | --- |
| Aplikácia | https://spintrack-sstz.vercel.app/ |
| Vercel projekt | `spintrack-sstz` / `prj_DQqSYzyGHOIfZnfT054PWDjhH3ss` |
| Supabase projekt | `spintrack-sstz` / `vjquiiaroinvcveaiixl`, región `eu-central-1` |
| Databáza | Komunitná migrácia aplikovaná, všetkých 6 tabuliek má RLS |
| Vercel premenné | `VITE_SUPABASE_URL` a `VITE_SUPABASE_PUBLISHABLE_KEY` pre Production, Preview a Development |
| Auth Site URL | `https://spintrack-sstz.vercel.app/` |
| Povolený návrat | `https://spintrack-sstz.vercel.app/` (staršie aliasy zachované) |
| E-mailová registrácia | Zapnutá, potvrdenie e-mailu zapnuté |
| Vlastné SMTP | **Nedokončené: chýba poskytovateľ a overená odosielacia doména** |

Migráciu znovu nespúšťaj na existujúcom produkčnom projekte. Obsahuje ju už tento repozitár; nastavenia Vercel a Supabase Auth sa nesynchronizujú samotným Git merge.

Na živej databáze prešla transakčná kontrola vytvorenia profilov, ochrany súkromnej zálohy, prijatia priateľstva, zdieľania iba povolených polí a opakovaného prijatia pozvánky bez duplikátu. Transakcia skončila `ROLLBACK`; testovacie účty a záznamy nezostali v produkcii. Nešlo o overenie doručenia registračných e-mailov ani o úplný test prihlásenia dvoch reálnych používateľov.

### Dokončenie e-mailov cez Resend

Predvolená služba Supabase doručuje iba členom tímu projektu. Verejná registrácia preto vyžaduje vlastné SMTP. Odporúčaný postup:

1. Pripoj Resend cez [Vercel Marketplace](https://vercel.com/marketplace/resend) k projektu `spintrack-sstz` a dokonči vytvorenie/prihlásenie účtu.
2. V Resend over vlastnú odosielaciu doménu pomocou DNS záznamov, ktoré poskytovateľ zobrazí. Adresa `vercel.app` nie je tvoja odosielacia doména.
3. V Supabase **Authentication → Emails → SMTP Settings** nastav meno odosielateľa `SpinTrack`, adresu na overenej doméne, host `smtp.resend.com`, port `465`, používateľa `resend` a API kľúč Resend ako SMTP heslo. Zapni vlastné SMTP a ulož.
4. Tajný kľúč vlož iba cez nastavenia poskytovateľa/Supabase. Nepatrí do GitHubu, klienta, `.env.example` ani premennej s prefixom `VITE_`. Samotný `RESEND_API_KEY` vo Verceli nenastaví Supabase SMTP.
5. Over registráciu e-mailom mimo tímu, potvrdenie odkazu, prihlásenie a obnovu hesla. Až potom označ SMTP za funkčné. Potvrdenie e-mailu nevypínaj ako náhradu za SMTP.

Zdroje: [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Resend so Supabase SMTP](https://resend.com/docs/send-with-supabase-smtp).

### Kontrola živého API

Použi Node.js 22 alebo novší. V ignorovanom `.env.local` nastav iba dve verejné premenné podľa `.env.example`, prípadne ich poskytni prostredím. Potom spusti:

```sh
npm run check:community
```

Kontrola číta Auth konfiguráciu, dostupnosť komunitných tabuliek a odmietnutie anonymného prístupu k súkromným tabuľkám. Pri dotazoch používa `limit=0`, nevytvára používateľov, neposiela e-maily a nemení databázu. Zlyhanie vráti nenulový exit kód. Nie je to náhrada kontroly SMTP ani RLS medzi prihlásenými účtami; na tie slúžia nižšie uvedené kroky a databázové testy. Publishable kľúče sú verejné, ale kontrola odmietne tajný/service-role kľúč ešte pred sieťovým požiadavkom.

## 1. Vytvor projekt (iba pre nové nasadenie)

1. Otvor https://supabase.com/dashboard a vytvor projekt (pre európskych hráčov zvoľ región v EÚ).
2. Otvor **SQL Editor → New query**. Spusti celý súbor [202610100001_community.sql](../supabase/migrations/202610100001_community.sql). Spúšťa sa raz v novom projekte. Potom spusti [202610180001_club_attendance.sql](../supabase/migrations/202610180001_club_attendance.sql), ktorý pridá klubové tréningy a dochádzku. V existujúcom projekte s hotovou prvou migráciou spusti iba túto novú migráciu.
3. V **Authentication → Providers → Email** povoľ prihlásenie e-mailom a heslom a potvrdenie e-mailu. Pri verejnej prevádzke nastav vlastný SMTP pre registračné e-maily a obnovu hesla; predvolený e-mailový servis Supabase má obmedzenia pre príjemcov a počet správ.
4. V **Authentication → URL Configuration** nastav **Site URL** na skutočnú adresu aplikácie. Do povolených **Redirect URLs** pridaj túto adresu a lokálnu vývojovú adresu, ak ju používaš. Potvrdzovacie a obnovovacie odkazy sa vracajú na hlavnú obrazovku aplikácie.
5. V **Project Settings → API / API Keys** nájdi URL projektu a **Publishable key** (prípadne starší `anon` kľúč). Nikdy nepouži `secret` ani `service_role` kľúč v prehliadači alebo v premenných začínajúcich `VITE_`.

## 2. Pripoj Vercel

V projekte Vercel otvor **Settings → Environment Variables** a nastav pre Production (a vlastné Preview prostredie, ak ho chceš používať):

| Premenná | Hodnota |
| --- | --- |
| `VITE_SUPABASE_URL` | URL tvojho Supabase projektu |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Verejný publishable/anon kľúč |

Tieto dve hodnoty sú určené pre prehliadač. Vlastnú ochranu dát zabezpečujú RLS pravidlá a oprávnenia z migrácie. Po zmene premenných sprav **Redeploy**. Vite ich vkladá pri zostavení aplikácie.

Na lokálny vývoj vytvor ignorovaný `.env.local` podľa `.env.example`, vlož rovnaké dve premenné a reštartuj Vite. V nastaveniach cloudového vývojového prostredia sú pripravené požiadavky na tieto premenné; ich uloženie nenastavuje premenné vo Verceli.

## 3. Over dva skutočné účty

1. Otvor aplikáciu v dvoch odlišných profiloch prehliadača. Cez ikonu účtu alebo **Viac → Komunita** zaregistruj dva účty a potvrď e-maily.
2. Prihlás oba účty. Nový účet má prázdny denník a vlastnú výbavu. Existujúci miestny denník prenes tlačidlom **Preniesť miestne údaje do účtu**. Prenesené aktivity sa automaticky nezverejnia.
3. V komunite vyhľadaj druhého hráča podľa mena alebo používateľského mena, pošli žiadosť a na druhom účte ju prijmi.
4. Pridaj tréning, označ priateľa, nastav dátum a prípadne začiatok. Zvoľ **Iba priatelia** alebo **Verejná**. Označenie priateľa samo prepne súkromný záznam na viditeľnosť pre priateľov.
5. Druhému účtu sa v **Komunita → Pozvánky** zobrazí aktivita. Až po **Pridať do kalendára** vznikne jeho vlastný kalendárový záznam. Opakované prijatie nevytvorí ďalšiu kópiu.
6. Over súkromnú, priateľskú a verejnú viditeľnosť tretím nepriateľským účtom. Súkromnú poznámku ani fotky nesmie vidieť v komunite alebo pozvánke.
7. Over odhlásenie, opätovné prihlásenie na inom zariadení, potvrdenie e-mailu a obnovu hesla. Pri zmene účtu sa načíta samostatný denník.

## Klubová dochádzka

V **Komunita → Kluby → Dochádzka** organizátor vytvorí termín, miesto, trvanie a cvičenia, určí termín odpovede a pozve prijatých priateľov. Pri tejto aktivite plní úlohu trénera jej organizátor; nejde o globálnu klubovú rolu. Čas tréningu a uzávierky sa zadáva podľa Slovenska (`Europe/Bratislava`).

Pozvaný hráč odpovie **Prídem / Neprídem / Neviem**. Odpoveď sa dá meniť do uzávierky. Organizátor vidí súhrn aj hráčov bez odpovede. Až po skončení tréningu môže označiť **Bol/a / Nebol/a**; skutočná účasť je oddelená od predbežnej odpovede.

Hráč s potvrdenou účasťou použije **Zapísať absolvovaný tréning**. Vznikne súkromný záznam s miestom, dátumom, cvičeniami a trvaním; s aktívnou raketou sa započíta opotrebovanie. Pôvod tréningu bráni opakovanému pridaniu na tom istom účte. Trvanie a súkromné vyhodnotenie sa upravia v denníku. Záloha účtu má stále režim posledného uloženého stavu, preto súbežné úpravy na viacerých zariadeniach nemožno automaticky zlúčiť.

Tabuľky `club_trainings` a `club_training_members` povoľujú čítanie iba organizátorovi a pozvaným. Hráč vidí svoju odpoveď, organizátor celý zoznam. Všetky zápisy prechádzajú databázovými funkciami; potvrdenie dochádzky je povolené iba organizátorovi po konci tréningu. Bez novej migrácie sa zobrazí správa, že dochádzka čaká na aktiváciu.

## Rýchly denník a spoľahlivá synchronizácia

Pri novom zázname sa údaje z posledného tréningu nekopírujú. Použité miesta sa ukladajú do návrhov pod poľom **Miesto** a pri ďalšom zápise sa vyberú jedným ťuknutím. Nové miesto pribudne po uložení aktivity alebo klubového tréningu. Návrhy čerpajú aj zo starších záznamov a zostanú uložené aj po zmazaní aktivity; patria k príslušnému denníku a zálohe účtu. Starší plán sa dokončí cez **Absolvované** po jeho skončení. Bez zadaného začiatku sa ponúkne až na konci dňa.

Tri nepovinné otázky pri dokončenej aktivite sa ukladajú súkromne. Najnovší cieľ z tréningu je viditeľný na hlavnej obrazovke aj v novom tréningu. Vyhodnotenie a mená spoluhráčov sa neposielajú do verejného zdieľania.

Stav nad obsahom rozlišuje miestne uloženie, čakanie, ukladanie, úspešnú zálohu a chybu. Nepodarený zápis zostane vo fronte, dá sa zopakovať a po návrate pripojenia sa odošle znova. Plné miestne úložisko má samostatné upozornenie.

V SSTZ a denníku vidíš poslednú úspešnú aktualizáciu, počet nových zápasov pri nej a aktuálnu chybu. Zápas s rovnakým dátumom a súperom ako ručný záznam ponúkne zlúčenie alebo ponechanie oboch. Zlúčenie zachová poznámky, taktickú poznámku aj raketu a použije oficiálny výsledok. Rozhodnutie ponechať oba sa ukladá. Pôvodná aktivita s fotkami a vyhodnotením zostane zachovaná a v denníku sa nezobrazí druhý importovaný riadok.
## Obnova denníka po prihlásení

Prihlásený účet má oddelené úložisko od pôvodného miestneho denníka. Po prihlásení aplikácia na každej obrazovke vyhľadá chýbajúce záznamy v `spintrack_sstz_data_v1` a ponúkne **Obnoviť môj denník do účtu**. Prenos vyžaduje kliknutie používateľa; údaje zdieľaného zariadenia sa nepriradia automaticky cudziemu účtu.

Obnova zlúči tréningy, zápasy, štvorhry, výbavu, súperov, profil SSTZ a rozpis. Rovnaké ID sa neduplikuje a existujúce údaje účtu majú prednosť. Starší formát `trainingSessions` bez `activities` sa prevedie do viditeľného denníka, súkromné poznámky zostanú súkromné a opotrebovanie výbavy sa znova nepripočítava. Nový účet prevezme pôvodnú ligu aj aktívnu raketu. Importované aktivity sa nezverejnia.

Pôvodný miestny kľúč sa nemení. Pred importom vznikne aj miestna kópia aktuálneho účtu pod `spintrack_before_recovery_<user-id>`; ak nie je miesto na túto zálohu, import sa zastaví. Cloudové uloženie používa existujúcu synchronizáciu účtu a prípadné zlyhanie je viditeľné v Komunite.

Miestne úložisko je viazané na presnú adresu a prehliadač. Ak údaje nie sú nájdené, otvor pôvodnú adresu v rovnakom prehliadači (vrátane režimu PWA) alebo importuj existujúcu JSON zálohu. Nemaž údaje prehliadača. Obnova hesla a registrácia teraz posielajú návrat na koreň aktuálnej adresy s koncovým `/`, aby zodpovedal povoleným adresám Supabase.

## Ako sa ukladajú údaje

- `user_data`: súkromná záloha denníka, výbavy a SSTZ údajov. Číta a zapisuje ju iba vlastník. Miestne údaje sú oddelené kľúčom používateľa. Pri probléme so zálohou sa zobrazí možnosť zopakovať uloženie; miestna novšia kópia sa obnoví pri ďalšom prihlásení. Záloha používa posledný uložený stav, nie zlúčenie súčasných úprav z viacerých zariadení.
- `shared_activities`: iba výslovne zdieľané verejné polia. Súkromné poznámky, fotky a údaje výbavy sa sem neodosielajú. Databáza navyše uplatňuje vlastný zoznam povolených polí.
- `friend_requests`: prístup k aktivitám pre priateľov vzniká až po prijatí žiadosti.
- `activity_invitations`: pozvať sa dajú iba prijatí priatelia. Súkromný záznam nemôže mať pozvánky. Zrušenie priateľstva odstráni vzájomné pozvánky a prístup k pôvodným aktivitám pre priateľov. Už prijaté kalendárové kópie zostávajú príjemcovi.
- `calendar_entries`: súkromná kópia prijatej aktivity patrí príjemcovi. Prijatie nezapisuje odohratý tréning, zápas ani opotrebovanie rakety. Zmeny pôvodnej aktivity neprepisujú prijatú kópiu. Zrušenie zdieľania alebo prepnutie na **Len ja** odstráni pozvánky a prístup k pôvodnému záznamu; už prijaté kópie zostanú v kalendári príjemcu.

Všetky tabuľky majú zapnuté RLS. Operácie priateľstva, zdieľania a prijímania pozvánok používajú databázové funkcie s kontrolou prihláseného používateľa. E-maily a heslá spravuje Supabase Auth; verejný profil obsahuje iba meno, používateľské meno a voliteľný klub. Komunita sa obnovuje pri návrate do aplikácie, cez tlačidlo Obnoviť a každú minútu pri otvorenej aplikácii.

## Vývojové kontroly

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
npm run dev
```

`tests/communityDatabase.test.mjs` vykonáva skutočnú migráciu v zabudovanom PostgreSQL (PGlite) a overuje prístup troch účtov, súkromné zálohy, prijatie priateľstva, odobratie prístupu, nezverejnenie súkromných polí a prijímanie pozvánok bez duplikátov. Nevyžaduje Supabase kľúče. E-mailové doručovanie a Supabase Auth treba overiť vo vlastnom nakonfigurovanom projekte podľa postupu vyššie.

## Kluby a import do denníka

Migrácia `20261017185313_clubs.sql` pridáva klubové skupiny. Zakladateľ vytvorí klub v **Komunita → Kluby**, pošle členom pozývací kód a v sekcii Členovia určí trénerov. Kód sa dá obnoviť, čím starý prestane platiť. Noví členovia sú vždy hráči. Zakladateľ má aj oprávnenia trénera.

Tréneri vytvárajú spoločné tréningy v rozpise. Každý člen môže dobrovoľne zdieľať aktivitu zo svojho denníka, označiť ďalších členov a prečítať si poznámky trénera. Klubové záznamy a spätná väzba sú dostupné iba členom; súkromné poznámky, fotky a vybavenie sa nekopírujú. Odchod odoberie prístup, existujúce zdieľané aktivity zostanú v klube (UI na to upozorňuje).

Označovanie priateľov funguje aj pri už zapísanej aktivite v **Komunita → Moje aktivity**. Pozvánku alebo klubovú aktivitu možno importovať do vlastného denníka. Import má stabilné ID podľa zdroja, je súkromný a vždy plánovaný. Dokončenie a prípadné opotrebenie si hráč nastaví až pri úprave vlastnej aktivity. Cudzie individuálne výsledky sa nepreberajú. Prijatá pozvánka sa v kalendári nezobrazuje druhýkrát, ak už bola importovaná do denníka. Zmena alebo odstránenie zdrojovej aktivity nemení už importovanú osobnú kópiu.

Databázové pravidlá sa testujú na skutočnom PostgreSQL engine (PGlite), vrátane cudzích klubov, odobratého členstva, podvrhnutia roly/autora, povyšovania trénerov, rotácie kódu a opakovaného zdieľania. Privilegované implementácie sú v nezverejnenej schéme `club_private`; verejné RPC sú `SECURITY INVOKER` a delegujú na implementácie s explicitnými kontrolami aktuálneho používateľa. Nové tabuľky majú RLS a explicitné granty.

Overenie pri nasadení klubov: 67 automatických testov, TypeScript a produkčný build prešli. Mobilný prehliadač (390 px, izolované API fixtures) overil vytvorenie rozpisu, označenie, poznámku, prijatie pozvánky, súkromný plánovaný import a uloženie do účtu bez opakovania. Produkčná databáza bola overená transakčným testom s rollbackom. Security Advisor nehlási nové klubové problémy; pôvodné upozornenia na [existujúce privilegované komunitné RPC](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) a [ochranu proti uniknutým heslám](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) zostávajú mimo tejto zmeny.

## Kluby priateľov, žiadosti a osobné pozvánky

Migrácia `20261024103351_club_connections.sql` pridáva bezpečný prehľad klubov prijatých priateľov a evidenciu žiadostí a pozvánok. Priateľ v sekcii **Komunita → Hráči** vidí názov klubovej skupiny, tvoju rolu a počet členov. Textové pole Klub v profile je od skutočného členstva odlíšené; samotný názov z profilu nevytvára možnosť vstupu. Klubové aktivity, poznámky, celý zoznam členov a pozývacie kódy zostávajú chránené pôvodným RLS.

O vstup možno požiadať cez klub prijatého priateľa. Žiadosť schvaľuje alebo odmieta zakladateľ či tréner daného klubu. Tieto roly tiež môžu poslať osobnú pozvánku prijatému priateľovi, priamo z jeho karty alebo v **Kluby → Členovia**. Pozvaný hráč vstup potvrdí sám, v sekcii Kluby alebo Pozvánky. Nový člen má vždy rolu hráča. Bežný hráč nemôže prijímať členov ani si sám prideliť trénera.

Prehľad obsahuje čakajúce odpovede, odoslané žiadosti, zrušenie a históriu vybavenia. Vstup cez existujúci kód naďalej funguje a automaticky vybaví prípadné čakajúce žiadosti. Opakované kliknutie nevytvorí duplicitné členstvo ani nezníži existujúcu rolu. Pri prijatí sa znovu overujú oprávnenia pozývajúceho a priateľstvo; stará prijatá pozvánka neobnoví neskôr odobraté členstvo. Nová tabuľka má RLS a zakázané priame zápisy. Implementácie RPC sú v nezverejnenej schéme `club_private`, verejné obálky sú `SECURITY INVOKER`.

Overenie pokrýva databázové scenáre na PGlite vrátane oddelenia cudzích klubov, neplatných pozvánok po odobratí roly alebo priateľstva, zrušenia, odmietnutia, opätovnej žiadosti a prijatia. Mobilný prehliadač s izolovanými odpoveďami API overuje zobrazenie klubov pri priateľovi, žiadosť, pozvanie, schválenie aj obnovenie členstva v rozhraní. Testy neposielajú pozvánky skutočným používateľom.

Nasadenie 24. 10. 2026: migrácia je aplikovaná v produkčnom Supabase. Prešlo 100 automatických testov, kontrola TypeScriptu a produkčný build. Mobilný prehliadač overil postup žiadosti a oboch strán pozvánok s izolovaným API, vrátane obnovenia členstva a rozloženia pri šírkach 320 a 390 px. Na živej databáze prešla transakčná kontrola klubov priateľov, schválenia žiadosti, prijatia pozvánky, idempotencie a ochrany pred cudzím účtom; všetky skúšobné dáta boli vrátené cez ROLLBACK. Security Advisor nehlási nové nálezy pre túto migráciu.

## Klubový hub: ankety, chat, turnaje a kalendár

Migrácia `20261219120000_club_hub.sql` pridáva ankety (`club_polls`, `club_poll_options`, `club_poll_votes`) a klubový chat (`club_messages`). Spusti ju v existujúcom projekte **iba raz** v SQL Editor-e Supabase, až po predchádzajúcich migráciách. Produkčná databáza sa touto zmenou nemení, kým ju nespustíš. Pri zmene nič iné nemusíš nastavovať.

Čo migrácia zavádza:

- **Ankety:** ktorýkoľvek člen klubu vytvorí anketu (2 až 12 možností, voliteľne viac odpovedí, voliteľná uzávierka). Hlasy vidia všetci členovia klubu. Pri jednej odpovedi kliknutie na už zvolenú možnosť hlas zruší. Anketu uzavrie alebo odstráni autor, tréner či zakladateľ. Hlasovanie sa po uzávierke zamkne aj na serveri.
- **Anketa o účasti:** pri tréningu alebo turnaji sa dá vytvoriť anketa **Prídem / Neprídem / Neviem** naviazaná na danú akciu. Zobrazí sa priamo pod tréningom v rozpise.
- **Chat klubu:** správy vidia iba členovia klubu. Odstrániť môže autor správy alebo zakladateľ. Chat sa obnovuje každých 15 sekúnd.
- **Turnaje v rozpise:** ktorýkoľvek člen môže pridať turnaj do rozpisu klubu alebo ho poslať z prehľadu turnajov SSTZ. Tréningy a podujatia môže pridávať iba tréner alebo zakladateľ.
- **Tréneri:** zakladateľ prepína rolu trénera jedným tlačidlom v sekcii **Členovia**.
- **Kalendár:** nadchádzajúce tréningy a turnaje klubu sa dajú pridať do kalendára jedným kliknutím (všetky naraz, alebo každý jednotlivo). Ide o plány; absolvovanie a výsledok si hráč označí sám.

Overenie: `tests/clubHub.test.mjs` skúša oprávnenia na PGlite (vlastník, tréner, hráč, cudzí účet, odstránený člen) a `tests/clubHub.helpers.test.mjs` pokrýva pomocné funkcie. Vizuálna kontrola v prehliadači v tomto prostredí nebola možná; pred nasadením ju prejdi na mobile aj na počítači.
