# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Komendy

```bash
open index.html                    # uruchomienie — bez serwera, bez build-kroku
node check-math.js                 # jedyny test: matematyka kosztorysu (headless, exit 1 = rozjazd)
node check-math.js sciezka.html    # ten sam test na innym wariancie pliku
git push miniu main                # deploy — Railway buduje i wdraża automatycznie
```

Nie ma bundlera, lintera ani frameworka testowego. `check-math.js` jest samowystarczalny (czysty `node`, zero zależności).

**Deploy:** https://kosztorys.up.railway.app — Railway (konto `miniu1970@gmail.com`, projekt `determined-gratitude`, serwis `kosztorys`), auto-deploy z każdego pushu na `miniu/main`. Repo `MiniuPL/kosztorys` — remote `miniu` (`origin` = `Leszek-wsbtechnika/kosztorys`, repo źródłowe). **Oba remote'y żyją osobno — `miniu` jest gałęzią deployową i wolno mu wyprzedzać `origin`; nie synchronizuj ich bez wyraźnej prośby.** Kontener: `Dockerfile` (obraz `caddy:2-alpine`) + `Caddyfile` — serwuje **wyłącznie** `index.html` z `/srv`, nasłuch `:{$PORT:80}` (Railway wstrzykuje `PORT`). `.dockerignore` trzyma dokumentację i `check-math.js` poza obrazem. Uwaga przy przenoszeniu z `file://` na domenę Railway: `localStorage` jest origin-scoped, więc zapisane kosztorysy i sesja Supabase **nie migrują** — przenieś je eksportem/importem JSON.

CDN (wymaga internetu przy pierwszym ładowaniu): SheetJS `xlsx 0.18.5`, `@supabase/supabase-js 2.105.1` (oba z `integrity` hash), Google Fonts (Inter Tight / Inter / JetBrains Mono). Cel: profesjonalny kosztorys naprawy pojazdów/maszyn (naczepy, przyczepy, ciągniki, maszyny) w układzie zbliżonym do Audatex/Audanet, do ubezpieczyciela. Pełne uzasadnienie struktury i badania w `PLAN.md`.

`index.html` (~1320 linii) — jeden plik CSS+HTML+JS; poza nim w repo są tylko `Dockerfile` + `Caddyfile` (deploy) i `check-math.js` (test). Frontend w systemie katalogsystem v2.0 (kierunek B „Panel”) — patrz sekcja Design System. Komentarz autora po `<head>` jest wymagany (zasada z `../CLAUDE.md`).

## Integracja z katalogsystem.pl (projekt `katalog`)

Łączy się z **tym samym projektem Supabase co `katalog`** (`SUPABASE_URL`/`SUPABASE_KEY` skopiowane z `katalog/index.html`; anon key jest publiczny, chroniony przez RLS). Używa go **tylko do ODCZYTU tabeli `parts`**.

Logowanie jest **nieblokujące — odwrotnie niż w katalogu** (gdzie login bramkuje całość). Tu app działa w pełni offline (wpis ręczny + import JSON); login OTP (8-cyfrowy, to samo konto co katalog) służy **wyłącznie do otwarcia pickera części**. Flow: `openLogin` → `sendOtpCode` (`sb.auth.signInWithOtp`) → `verifyOtpCode` (`verifyOtp type:'email'`) → `onConnected` → `loadCatalog` (paginacja `parts` po 1000) → `openPicker`. `init()` cicho wznawia sesję jeśli istnieje. RLS `read_parts` = `TO authenticated USING(true)`, więc każda rola (nawet `nowy`) czyta części. Picker **podświetla pozycje już obecne w kosztorysie** (zielony pasek + plakietka „✓ w kosztorysie"): `renderPicker()` liczy raz na render dwa zbiory — `katId` oraz znormalizowane nazwy (`trim().toLowerCase()`, jak `jestJuz()`) — i nie odpytuje `K.czesci` per wiersz, bo lista ma do 300 pozycji. Klik w pozycję już wziętą **nic nie dodaje** (toast), a klik w nową oznacza wiersz **w miejscu** (`el.classList.add('in')`), bo przebudowa listy gubiłaby pozycję przewijania. `pickPart` zapisuje `katId` w wierszu części — to jedyne miejsce, które je nadaje; zapas po nazwie dotyczy **wyłącznie wierszy bez `katId`** (stare zapisy, wpis ręczny, modal) — gdyby obejmował wszystkie, wzięcie jednej pozycji podświetlałoby i blokowało każdą inną pozycję katalogu o tej samej nazwie, a katalog ma własne wykrywanie duplikatów nazw. Picker → `pickPart` dodaje **dwa** wiersze z jednej części: do `czesci` (nazwa + cena netto) **oraz** do `robocizna` (ta sama nazwa, rodzaj `W`, `czasRbg:''` puste do uzupełnienia). Filtr Kategorii (`#picker-cat`, `catalogCats`/`fillPickerCats`) + wyszukiwarka **wielowyrazowa OR** (każde słowo osobno, unia; ranking wg liczby trafionych słów) — `renderPicker()`. `zestawienie` katalogu **nie jest** dostępne (localStorage origin-scoped) — picker zastępuje „pobieranie zamówienia".

## Integracja z LakierSystem (`lakierowanie.katalogsystem.pl`)

Kalkulator czasu lakierowania (repo `~/Projekty/lakierowanie_dm2`) otwiera kosztorys z `#lakier=<base64url(UTF-8 JSON)>`, payload `{v:1, src:'lakierowanie', rows:[{element, m2, czasRbg, ref?}]}`. `importLakierFromHash()`:
- działa w `init()` po `writeDomFromState()`/`recalc()` oraz na `hashchange`, bo reużyta karta `window.open(…,'kosztorys')` zmienia tylko hash
- waliduje payload: `v===1`, max 50 wierszy, liczby ≥ 0, `element` ≤ 200 znaków, wiersze z czasem 0 odpadają
- pyta `confirm` („zaktualizować X i dodać Y”), potem `mergeLakier(K.lakier, rows)`: wiersz z tym samym `ref` dostaje nową nazwę, m² i czas (`matKwota` bez zmian), reszta dopisana z `matKwota:0` (materiał z %); `recalc()` + `persist()`
- dopasowanie **wyłącznie po `ref`**, nigdy po `id` — `idc` startuje od nowa przy `resetAll` i wczytaniu JSON, więc stary `ref` trafiłby w obcy wiersz. Stary LS bez `ref` → zawsze dopisanie
- **najpierw** czyści hash (`history.replaceState`), więc F5 nie dubluje wierszy

Strażnik `typeof location` jest potrzebny, bo stub w `check-math.js` nie ma `location`/`history`.

Kierunek odwrotny: „→ Policz w LakierSystem” (stopka bloku Lakierowanie) → `sendToLakierSystem()`:
- `buildLakierSystemPayload(K, ret)`: wiersze `K.lakier` z nazwą i czasem 0/pustym; każdy dostaje (jeśli nie ma) `r.ref = 'k'+K.sid+'-'+r.id` zapisany na wierszu; `nowa = jestJuz(K.czesci,'nazwa',element)`
- `K.sid` = id dokumentu w `blankState()` (nowy przy `resetAll`; stare zapisy dostają go przy `loadPersist`/imporcie JSON)
- `window.open(<LS>#kosztorys=<base64url>, 'lakierowanie')`; adres LS: `kosztorys_lakiersystem_url` w localStorage (bez UI, do testów lokalnych), domyślnie produkcja. Zablokowane okno → link do schowka
- `ret = location.href` bez hasha: LS odsyła wyniki tam, skąd przyszły; `init()` ustawia `window.name='kosztorys'`, więc odpowiedź trafia do tej samej karty

Znane ograniczenie: druga, starsza karta kosztorysu trzyma w pamięci stare `K`. Łagodzi to nasłuch `storage` na `kosztorys_v1` (wczytuje stan zapisany przez inną kartę). Jeśli jednak stara karta zapisze coś, zanim zdarzenie dotrze, import zostanie nadpisany.

## Architektura krytyczna

### `recalc()` vs `refreshTotals()` — NIE łączyć (bug fokusa)

Najważniejsza zasada pliku. Pola w tabelach mają `oninput`/`onchange`. Gdyby handler przebudowywał `<tbody>` (innerHTML), edytowany `<input>` zostałby zniszczony → utrata focusu po jednej literze.

- `refreshTotals()` — przelicza sumy i aktualizuje **tylko komórki wartości po `id`** (`vc-{id}`, `rs-{id}`, `rv-{id}`, `lr-{id}`, `lt-{id}`) + subtotale + `#sumbox`. Przełącza też klasę `tr.zero` na wierszach o wartości 0 (przez `cell.closest('tr')`; matdod po `mk-{id}`) — dziś tylko sygnał wizualny na ekranie, bo wydruk filtruje pozycje sam. Nie dotyka inputów. Zwraca obiekt sum. Wołane przy **każdym** `oninput` (`upd()`, `onStawki()`).
- `recalc()` = `render*()` (pełna przebudowa wierszy) + `refreshTotals()`. Wołane **tylko** przy dodaj / usuń / wczytaj / reset.

**Reguła: żaden handler `oninput` nie może wołać `recalc()` ani przebudowywać wiersza.** Dodając nową kolumnę liczoną, nadaj komórce `id` i aktualizuj ją w `refreshTotals()`.

### Stan i persystencja

Globalny obiekt `K` (`blankState()`): `meta`, `obiekt`, `stawki`, oraz tablice `czesci` / `robocizna` / `lakier` / `matdod` (każdy wiersz ma `id` z `uid()`), plus `uwagi`/`podpis*`/`podstawa`. localStorage: `kosztorys_v1` = `{K, idc}`, autosave debounced w `touch()`/`persist()`. `loadPersist()` merguje wczytany stan z `blankState()` (osobno `stawki`), więc **nowa stawka z domyślną wartością wchodzi także do starych zapisów** i zmienia ich sumy — świadoma decyzja przy normaliach (2%), o której trzeba pamiętać dodając kolejne stawki. JSON eksport/import to surowy zrzut `K`; XLSX (`exportXlsx`) i druk generowane z `K`. Wydruk **nie korzysta z ekranowego DOM-u** — patrz sekcja Wydruk. Motyw ekranu (`light`/`dark`) nie wpływa na wydruk.

DOM↔stan: `readMetaFromDom`/`readStawkiFromDom` (DOM→K), `writeDomFromState` (K→DOM, po wczytaniu/imporcie). **`readMetaFromDom` podmienia całe `K.obiekt`**, więc pola bez odpowiednika w DOM (dziś `vinKrotki`) trzeba w nim jawnie przepisać — inaczej giną przy pierwszym `touch()`.

### VIN i dane warsztatu

- **VIN**: `maxlength=17`, `vinInput()` wielkie litery (z zachowaniem pozycji kursora) i przycięcie do 17 znaków. Krótszy numer **nie jest błędem** — maszyny mają krótsze numery fabryczne — więc `vinCheck()` (na `blur`) pokazuje pytanie w `#vin-warn`, a `vinAccept()` zapisuje potwierdzenie w `K.obiekt.vinKrotki`. Każda edycja numeru kasuje flagę i pytanie wraca.
- **NIP warsztatu**: w stanie trzymany jako **same cyfry** (`nipDigits`), w polu i na wydruku z myślnikami (`nipFmt`). `nipCheck()` na `blur` sprawdza długość 10 i sumę kontrolną (wagi `6,5,7,2,3,4,5,6,7`, modulo 11, reszta 10 = numer nieprawidłowy) — ostrzeżenie w `#nip-warn` jest **nieblokujące**, jak przy VIN-ie. W XLSX idzie z myślnikami dla czytelności — SheetJS i tak zapisuje oba warianty jako tekst (`t:"s"`, sprawdzone przez `aoa_to_sheet`), więc nie chodzi o typ komórki. Wiersz warsztatu w arkuszu pojawia się **tylko** przy `sporzTyp==='Warsztat'`.
- **Warsztat**: `K.meta.sporzTyp` (`Rzeczoznawca`/`Warsztat`) steruje widocznością bloku `#warsztat-box` (`onSporzTyp`). Dane siedzą w `K.warsztat` (część kosztorysu), a zapamiętana kopia — pod **osobnym** kluczem localStorage `kosztorys_warsztat`, ustawiana w oknie Ustawienia (sekcja niżej). Przeżywa reset, wchodzi do nowego kosztorysu o rodzaju „Warsztat” i wskakuje sama przy przełączeniu na „Warsztat" z pustymi polami. `nipCheck(inId,warnId)`/`nipWarn(…,warnId)` mają domyślnie pole kosztorysu, okno Ustawień podaje własne (`u-w-nip`/`u-nip-warn`).

### Tabele na ekranie: zawijanie i regulowane kolumny

- Kolumny tekstowe (`nrKat`, `nazwa`, `opis`) to **`<textarea class="txt">`**, nie `<input>` —
  input nie zawija tekstu, więc długie nazwy części znikały za krawędzią kolumny. `autoGrow()`
  ustawia wysokość na `scrollHeight+2` (globalne `box-sizing:border-box` → `scrollHeight` bez ramek),
  `txtKey()` przechwytuje Enter (`preventDefault`+`blur`), więc **w danych nigdy nie ma `\n`** —
  zawijanie jest wyłącznie wizualne i nie dotyka XLSX-a ani wydruku. Treść escapuje `pE()`, nie
  `esc()`: wewnątrz `<textarea>` nieescapowany `&` rozjechałby wartość przy kolejnym renderze.
- Po `render*()` leci **jeden** przebieg `growAll(tbody)`, nie `autoGrow()` na wiersz — inaczej
  28 pozycji to 28 przeliczeń layoutu przy każdym `recalc()`.
- Szerokości: `<colgroup>` + `table.tbl-fix{table-layout:fixed}` **tylko** w tabelach Części
  i Robocizny (pozostałe dwie nie mają colgroup i przy `fixed` rozjechałyby się na równe kolumny).
  Uchwyt `.col-grip` w `<th>`; przeciąganie zamraża kolumny w pikselach i zmienia **parę**
  (ciągnięta +dx, sąsiednia −dx), więc suma zostaje stała. Zapis w `localStorage['kosztorys_kolumny']`
  jako procenty — **poza `K`**, bo to preferencja urządzenia, nie dane kosztorysu (ten sam wzorzec
  co `kosztorys_warsztat`). Niezgodna liczba kolumn w zapisie → wartości domyślne `KOL_DEF`.

### Wyliczenia (czysty JS)

- część: `cenaNetto*ilosc*(1+rabat/100)*(1-potracenie/100)` — **rabat ma znak minus** (`-10` = 10% rabatu), zawsze przez `rabatNorm()` (0…−100; wpisane `10` → `-10`). Potrącenie dodatnie przez `procNorm()` (0…100). Do 12.2026 rabat był dodatni — `migrujRabaty()` w `loadPersist`/imporcie JSON przelicza stare zapisy (idempotentnie)
- robocizna: `czasRbg * stawkaFor(kategoria)` — `BL`→stawka blacharska; `MECH`/`EL`/`DEM-MONT`→mechaniczna
- lakier: `robocizna = czasRbg*stawka_lak`; `materiał = matKwota>0 ? matKwota : robocizna*matlak%` (wpisana kwota ma pierwszeństwo; 0 = auto ze wskaźnika; `matlak` domyślnie 40%)
- normalia = `suma_części * normalia%` (auto w podsumowaniu; blok „Materiały dodatkowe" to osobne pozycje ręczne, **nie** normalia) Dawna pozycja „materiały pomocnicze (% robocizny)" zniknęła — normalia ją zastępują, a `matpom` ze starych zapisów jest ignorowane.
- opust od całości: `K.stawki.opust` (≤0, `rabatNorm`) liczony od `razemNetto` → `opustKw`, `nettoPoOpuscie`; **VAT i brutto liczą się od `nettoPoOpuscie`**, podstawa `netto` kwoty końcowej też. Wiersze „Opust”/„Netto po opuście” na ekranie, wydruku i w XLSX tylko gdy `opustKw≠0`
- podsumowanie: Σ → netto → opust → VAT → brutto → korekty (`+ ubytek merkantylny`, `− udział własny`); `K.podstawa` ('netto'/'brutto') wybiera bazę kwoty końcowej
- „rbg × stawka” w podsumowaniu (ekran + wydruk + XLSX — w arkuszu kolumny Kwota / Czas / Stawka, pod-wiersze zawsze): `rbgRozbicie()` (grupy `bl`/`mech`/`lak` z `h`, `st`, `kw`; zwracane jako `rbg` z `refreshTotals()`) + `rbgEtykiety()`. Kwota grupy = suma wartości wierszy, nie `round2(Σh×st)` — zgodna z sumą bloku co do grosza. Jedna grupa naprawcza → opis w etykiecie, obie → suma rbg w etykiecie + pod-wiersze `.sumrow.sub` / `tr.sub`
- `round2()` na każdym kroku (jak w `katalog`/`czas`); `fmtPl()` ma `useGrouping:'always'`, bo pl-PL domyślnie nie grupuje czterech cyfr i w kolumnie kwot „4258,29" stało obok „18 514,30"

**Rabat i potrącenie w Stawkach ustawiają WSZYSTKIE wiersze części** (`onDomyslnaCzesci(pole,koniec)`, decyzja z 12.2026 — wcześniej działały tylko dla nowych wierszy i użytkownik odbierał to jako błąd). `oninput` zmienia dane i woła `refreshTotals()` (fokus zostaje w polu stawki), `onchange` poprawia wpis w polu i woła `recalc()`, żeby inputy w wierszach pokazały nową wartość. Wartość nadal jest per-pozycja (można ją potem zmienić w wierszu) i nowe wiersze prefillują się z `K.stawki` → brak podwójnego liczenia. Pozostałe stawki (rbg, VAT, normalia, matlak) działają globalnie jak dotąd.

### Ustawienia (wstępne dane powtarzalne)

Przycisk „Ustawienia” w `.akcje` → modal `#ov-ustawienia` (`openUst`). Plan i uzasadnienie: `PLAN.md`, sekcja „Ustawienia”.

- Trzy klucze localStorage, wszystkie **poza `K`**: `kosztorys_ustawienia` (`sporz`, `sporzTyp`, `podpis`, `podstawa`, `uwagi`, `stawki` = bl/mech/lak/matlak/normalia/vat), `kosztorys_warsztat`, `kosztorys_numeracja`. Rabat, potrącenie, opust, ubytek i udział własny są per szkoda — **nie** należą do Ustawień.
- `blankState()` czyta Ustawienia (`loadUst()`; `factoryUst()` = wartości fabryczne gdy brak klucza). Dlatego `UST_KEY` i `WARSZTAT_KEY` są zadeklarowane **przed** `let K = blankState()` — przeniesione niżej dałyby TDZ przy starcie. Pusty podpis = imię i nazwisko; warsztat wchodzi tylko przy rodzaju „Warsztat”.
- Skutek uboczny, zaakceptowany przez użytkownika: stare zapisy bez jakiejś stawki dopełniają ją z Ustawień (merge z `blankState()` w `loadPersist`/`importJsonFile`).
- `cleanUst(o,bad,base)` waliduje pole po polu (stawki ≥0, procenty ≤100, `podstawa`/`sporzTyp` z listy); błędne pole → do `bad`, w wyniku wartość z `base`.
- Pola okna **nie mają handlerów zmieniających `K`** — wszystko robi `ustZapisz()` (onclick, więc `recalc()` wolno). Zapis: trzy klucze → bieżący kosztorys dostaje tylko **puste** pola (sporządzający razem z rodzajem, podpis, uwagi, warsztat przy rodzaju „Warsztat”) → stawki i podstawa tylko po `confirm` → numer, gdy `auto` i pole Nr puste. `openUst`/`ustZBiezacego`/`ustZapisz` zaczynają od `readMetaFromDom()+readStawkiFromDom()`.
- „Weź z bieżącego kosztorysu” i „Przywróć wartości fabryczne” tylko wypełniają formularz. Fabryczne nie ruszają warsztatu ani numeracji (wyzerowany licznik = powtórzone numery).
- Eksport/import: `{v:1, src:'kosztorys-ustawienia', ustawienia, warsztat, numeracja}`; `ustImportDane()` (czysta, testowana) wypełnia formularz bez zapisu, licznik z innego roku → 1. `importJsonFile` odrzuca plik ustawień, bo `Object.assign(blankState(),o)` wyczyściłby kosztorys.
- Nagłówek: akcje (status + 7 przycisków) zajmują ~790 px z 822 px dostępnych obok marki tylko przy pełnej szerokości kontenera (1280px) — dlatego przy `max-width:1279px` schodzą do drugiego wiersza. Status po połączeniu to krótkie „Połączono” (pełny tekst w `title`); „Połączono z katalogiem” rozwalało pasek. Kolejny przycisk = zmierz szerokości od nowa.

### Numeracja automatyczna

Konfiguracja (przełącznik „numeruj automatycznie”, wzór, następny numer, podgląd) siedzi w oknie Ustawienia; pod polem Nr został tylko przycisk „Nadaj numer teraz” (`nadajNumer(true)`). Stan pod **osobnym** kluczem `kosztorys_numeracja` = `{auto, wzor, n, rok}` (poza `K`, jak `kosztorys_warsztat`). Tokeny wzoru: `{n}`, `{rrrr}`, `{rr}`. `loadNum()` zeruje licznik, gdy `rok` ≠ bieżący rok systemowy. Numer nadaje `resetAll()` (gdy `auto`) oraz zapis Ustawień z włączonym `auto` przy pustym polu; ręczna edycja `m-nr` nie rusza licznika. Licznik jest per przeglądarka — duplikaty między urządzeniami to zaakceptowane ograniczenie (do czasu tabeli `kosztorysy` w Supabase).

### Legenda skrótów na wydruku

`legendaHtml(cz,rb)` jest doklejana do bloku podpisów na końcu `printBlocks()` (jeden blok z `keepPrev`, więc legenda nigdy nie zostaje sama na kartce). Pokazuje tylko kody, które wystąpiły w drukowanych pozycjach, plus stałe (rbg, netto, „−”). Znaczenia w jednej stałej `LEGENDA` — nowy kod w `<select>` = wpis w `LEGENDA`. Ustalone z użytkownikiem: O oryginał, Q część o wysokiej jakości, P zamiennik, Z zamiennik o niskiej jakości, Wym/Zam demontaż i montaż.

### Modal „Dodaj pozycję" (`openEntry`/`submitEntry`)

Jedno okno → fan-out do trzech bloków wg wypełnionych pól: cena lub nr katalogowy → `czesci`; robocizna naprawcza >0 → `robocizna`; robocizna lakiernicza >0 → `lakier`. Wspólna `nazwa`. Otwierane przyciskiem „＋ Dodaj pozycję" w blokach Części i Robocizna (obok „pusty wiersz" i pickera).

### Przycisk „→" w wierszu części (`openMove`/`submitMove`)

Ta sama pozycja bywa w kosztorysie trzy razy (część + robocizna + lakier). Przycisk „→" obok „×"
otwiera `#ov-move` z dwoma checkboxami i dokłada wiersze o tej samej nazwie — kształt wierszy
przepisany z `pickPart()` i `submitEntry()`, żeby istniały trzy ścieżki dodawania, a nie trzy
definicje wiersza. **Czas (rbg) zostaje pusty**: wiersz ma wartość 0, więc jest wyszarzony
(`tr.zero`) i nie trafia na wydruk, dopóki użytkownik go nie uzupełni — toast mówi to wprost.
Duplikaty wykrywane po `trim().toLowerCase()`; gdy nic nie zostaje do dodania, modal nie zamyka się
i pokazuje, co pominął. Kolumna akcji w tabeli części ma przez to 6% (`KOL_DEF.czesci`), nie 3%.

### Wydruk — osobny dokument, nie przemalowany ekran

`buildPrintDoc()` renderuje `#printdoc` z `K`: statyczne `<table>`/`<div>`, **zero `<input>`**.
Powód jest twardy: `<input>` nie zawija tekstu, więc drukowanie formularza ucinało nazwy części
i wypychało kolumnę „Wartość netto" poza szerokość A4. `@media print` ukrywa ekran regułą
`body > *:not(#printdoc){display:none}` — nie listą selektorów, żeby nowy modal nie wyciekł na papier.

- **Wydruk nic nie liczy.** Sumy bierze z `refreshTotals()` (nie `recalc()` — ten przebudowuje
  wiersze i zabiłby fokus przy Ctrl+P), wartości pozycji z `valCzesc()`/`valRobocizna()`/`valLakier()`.
- Wejścia: `beforeprint` (Ctrl+P) oraz `doPrint()` z przycisku. **Nigdy z `init()`** — stub DOM
  w `check-math.js` nie ma layoutu, więc pomiary rzuciłyby wyjątek udający zepsutą matematykę.
- **Paginacja własna**, bo Chrome nie wspiera pól marginesowych `@page`, a numer strony ma być
  w nagłówku. `PG_W/PG_H/PG_SLACK` (mm) muszą zgadzać się z `.printdoc .pg{height}` w `@media print`;
  `271mm + 2×12mm` marginesu mieści się w 297mm A4 — przy 273mm pojawiały się puste kartki.
- Pomiar idzie przez **sondę** `position:absolute;left:-10000px;visibility:hidden` z klasą `.printdoc`
  (element w `display:none` ma `offsetHeight` 0, a bez klasy mierzyłby inne style). Budżet strony =
  wysokość pustej strony odjęta od limitu — łapie też marginesy nagłówka i stopki.
- Tabela dłuższa niż strona jest dzielona z powtórzonym nagłówkiem kolumn i dopiskiem „ciąg dalszy";
  pojedynczy wiersz na końcu strony (sierota) jest przenoszony w całości.
- Blok z `keepPrev:true` (dziś: podpisy razem z legendą — jeden blok) nie zaczyna strony sam — gdy się nie mieści, zabiera ze sobą
  poprzedni blok (podsumowanie albo uwagi). Wcześniej podpisy lądowały same na ostatniej kartce.
- Puste pola, zerowe stawki i sekcje bez pozycji **nie drukują się wcale**. `markZero()`/`tr.zero`
  zostały tylko dla ekranu — wydruk filtruje pozycje sam.
- Sekcje są numerowane (`1 · Dane kosztorysu` … `7 · Podsumowanie`) numeratorem zliczanym w
  `printBlocks()`, więc pominięcie pustej sekcji nie robi dziury w numeracji.
- Stopka każdej strony: `Kosztorys sporządzony w programie: KosztorysSystem · normy czasowe
  i ceny wg danych własnych` + numer kosztorysu po prawej.
- **PDF powstaje przez „Zapisz jako PDF" w oknie druku** — świadomie bez biblioteki PDF, żeby nie
  dokładać zależności CDN. Przycisk w appbarze (`doPrint()`) nazywa się „Drukuj / PDF" i buduje
  dokument sam, bo `beforeprint` nie wszędzie jest pewne.

### Design System: katalogsystem v2.0, kierunek B „Panel” (6.12.2026)

Wygląd jak panel katalogsystem.pl i Lakierowanie (skill `/strona`, `references/tokens-panel.css` wariant 2, `~/.claude/skills/strona/DESIGN.md`). Opinie, Korelacja i katalog zostają w kierunku A — tu nie mieszaj.

Tokeny: `:root` (**jasny, domyślny**) + `[data-theme="dark"]`, wartości w hex. Stare nazwy są **aliasami** nowych tokenów, więc reguły ekranu ich używają bez zmian: `--primary` = niebieski jako tekst, `--ember` = niebieski fokusu i uchwytów kolumn, `--cta`/`--on-cta` = niebieski przycisk główny (`.tbtn.primary`), `--accent` = zieleń (potwierdzenia, „Dodaj z katalogu”, „w kosztorysie”), `--danger` = czerwień (błędy, VIN/NIP). Zaokrąglenia 8/10/12 px (`--r-sm/md/lg`), delikatne cienie paneli (`--shadow-card`), etykiety pól i nagłówki kolumn w Inter (mono tylko dla VIN), bez wersalików, bez emoji w przyciskach. Strzałka `<select>` z tokenu `--select-arrow` (osobny kolor w każdym motywie). Motyw: `localStorage['theme']` (`light`/`dark`), `applyTheme()` ustawia atrybut `data-theme` na `<html>`; jednolinijkowy skrypt w `<head>` robi to przed stylami (jedna linia, bo `check-math.js` bierze pierwszy `<script>` z nową linią).

Fonty (Google Fonts, Caddy serwuje tylko `index.html`): Inter Tight (`--display` — nagłówki sekcji, kwoty sum, 600), Inter (`--sans` — treść, etykiety, przyciski, pola), JetBrains Mono (`--mono` — tylko VIN), Georgia (`--serif` — wyłącznie wydruk). Wydruk (`.printdoc`) ma własne style i nie zależy od tokenów ekranu.

**Liczby to Inter z `font-variant-numeric:tabular-nums`, waga 600** — `td.val`, `.sumrow .amt`, `.pick .pr`, `.stawki .fld input`, `td.num input`, `.auto-mat`. Serwowany Inter ma wagi 400–600 — proś o 600 jawnie.

Nagłówek (`header.top`): marka katalogsystem.pl + „Kosztorys” (link do panelu), menu „Narzędzia” z listą wszystkich narzędzi (`NARZEDZIA` w drugim, osobnym `<script>` na końcu — kopia `APPS` z `~/Projekty/cc/panel/index.html`; zmiana listy = 5 plików, patrz skill), status połączenia i przyciski aplikacji w `.akcje`, motyw, menu mobilne ≤860 px (≤1279 px akcje schodzą do drugiego wiersza). Treść w `<main class="wrap" id="tresc">`, wąska granatowa stopka z linkami do regulaminu i polityki prywatności. `.overlay` ma `z-index:400`, nad przyklejonym nagłówkiem (300). Wydruk ukrywa wszystko poza `#printdoc` (`body > *:not(#printdoc)`), więc nagłówek i stopka nie wymagają osobnej reguły.

**Pułapka specyficzności — dwa razy już ugryzła.** Reguła pól obejmuje `.fld input,.fld select,.fld textarea` (0-1-1), więc:
- `input[type=number]` (0-1-1, ale *później* w pliku) bije `td input` (0-0-2) — kolumny liczbowe w tabelach wymagają jawnego wypisania `td input[type=number]`, inaczej dostają tło i padding pola formularza.
- `td textarea` (0-0-2) przegrywa z `.fld textarea` i dostaje `min-height:72px` oraz tło pola —
  stąd selektor **`td textarea.txt`** (0-1-2).
- skrót `background:` z tamtej reguły kasuje `background-repeat`/`background-position` strzałki `<select>` — reguły strzałki muszą mieć **tę samą** specyficzność (`select,.fld select,td select`), a tło w tabelach ustawiać przez `background-color`, nie skrót. Objaw: strzałka kafelkuje się na całym polu (widoczne tylko w jednym motywie).

## Weryfikacja

**Matematyka — `node check-math.js`.** Skrypt wyciąga inline `<script>` regexem i odpala go w `vm` ze stubem `document`/`supabase`/`localStorage`, po czym porównuje `recalc()` z ręcznie policzonymi kwotami. `recalc()` zwraca pełny obiekt sum — ten sam kod liczy ekran, XLSX i wydruk, więc jeden test pokrywa wszystkie trzy. Odpalaj po **każdej** zmianie w pliku, także czysto wizualnej: to najtańszy dowód, że przebudowa CSS nie ruszyła logiki.

Dwie pułapki stuba, o które łatwo się potknąć pisząc podobny test:
- `let K` i `function recalc` żyją w zasięgu skryptu, **nie** na `globalThis` — trzeba je wystawić dopiskiem `;globalThis.__K=K;globalThis.__recalc=recalc;` do kodu podawanego do `runInContext`.
- Stub elementu musi mieć `querySelectorAll`, `querySelector`, `children` i `addEventListener` —
  `growAll()`/`applyKolumny()` wołane z `render*()` i `init()` sięgają po nie na starcie.
- Stawki ustawiaj przez **DOM** (`$('s-bl').value=…`), nie przez `K.stawki` — `refreshTotals()` zaczyna od `readStawkiFromDom()` i nadpisze wartości wstrzyknięte prosto do stanu. Dodatkowo `init()` woła `writeDomFromState()`, więc zaraz po starcie w stubie siedzą domyślne stawki z `blankState()`.

**Wydruk — bez okna drukowania.** Najpierw **zwęź okno do szerokości strony**: 186 mm ≈ 703 px przy
96 dpi, więc viewport ~760 px. Przy szerokim oknie wszystko się mieści i nie zobaczysz przelewu kolumn —
czyli dokładnie tej klasy błędu, przez którą powstał osobny widok wydruku. Potem:

```js
buildPrintDoc();                        // beforeprint nie leci przy podglądzie
for (const sh of document.styleSheets) {
  let rs; try { rs = sh.cssRules; } catch (e) { continue; }   // arkusz Google Fonts rzuca SecurityError
  for (const r of rs)
    if (r.media && r.media.mediaText.includes('print')) r.media.mediaText = 'screen';
}
```

**Nie wołaj `buildPrintDoc()` ponownie po przełączeniu mediów** — reguła `body > *:not(#printdoc){display:none}`
ukrywa wtedy sondę (ma klasę `.printdoc`, nie id), pomiar daje 0 i całość „mieści się” na jednej stronie
z przelewem. Do kolejnego pomiaru przełącz media z powrotem na `print`, zbuduj, i dopiero potem na `screen`.

Kontrola numeryczna zamiast oglądania: sklonuj każdą `.pg` do sondy i sprawdź, że `offsetHeight`
nie przekracza `271mm` — przelew oznacza obcięcie treści (`overflow:hidden`), a nie widać go na
zrzucie. Do tego: brak pustych stron, numeracja zgodna z liczbą `.pg`, sumy identyczne z ekranem.

Render / picker / OTP / oba motywy — wzrokowo w przeglądarce.

## Poza zakresem v1 (przyszłość — patrz `PLAN.md`)

Tabela `kosztorysy` w Supabase (trwałe, współdzielone kosztorysy) + RLS · persystencja `zestawienia` katalogu (cross-device „zamówienia") · własna baza norm czasowych (autocomplete) · PDF z biblioteki zamiast `window.print`.
