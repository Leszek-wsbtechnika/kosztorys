#!/usr/bin/env node
/* Headless test matematyki kosztorysu — jedyny automatyczny test w tym projekcie.
 *
 *   node check-math.js            # domyślnie index.html
 *   node check-math.js index.html
 *
 * Wyciąga inline <script> z index.html i odpala go w `vm` ze stubem DOM.
 * Cała matematyka (valCzesc/valRobocizna/valLakier/refreshTotals) jest czystym JS
 * i nie dotyka niczego poza .value/.textContent, więc stub wystarcza.
 *
 * Stawki ustawiamy przez DOM, nie przez K.stawki — refreshTotals() zaczyna od
 * readStawkiFromDom(), więc nadpisałby wartości wstrzyknięte prosto do stanu.
 * Uwaga: init() woła writeDomFromState(), przez co po starcie w stubie siedzą
 * domyślne stawki z blankState() — dlatego wpisujemy swoje dopiero po odpaleniu.
 */
const fs = require('fs'), vm = require('vm');

const file = process.argv[2] || 'index.html';
const html = fs.readFileSync(file, 'utf8');
const m = html.match(/<script>\n([\s\S]*?)<\/script>/);
if (!m) { console.error('Nie znaleziono inline <script> w ' + file); process.exit(2); }

function mkEl(id) {
  return { id, value:'', textContent:'', innerHTML:'', className:'', style:{}, checked:false,
    classList:{ toggle(){}, add(){}, remove(){} },
    closest(){ return { classList:{ toggle(){} } }; },
    appendChild(){}, setAttribute(){}, getAttribute(){ return null; },
    querySelectorAll(){ return []; }, querySelector(){ return null; }, children:[],
    focus(){}, blur(){}, addEventListener(){} };
}
const els = {};
const document = {
  getElementById: id => els[id] || (els[id] = mkEl(id)),
  documentElement: { classList:{ toggle(){} }, setAttribute(){}, getAttribute(){ return null; } },
  createElement: () => mkEl('tmp'), querySelectorAll: () => [], addEventListener(){}
};
const store = {};
const ctx = {
  document, console, setTimeout, clearTimeout, XLSX:{}, alert(){}, confirm:()=>false,
  window:{ addEventListener(){}, print(){} },
  TextEncoder, TextDecoder, btoa, atob, Uint8Array,
  localStorage:{ getItem:k=>store[k]??null, setItem:(k,v)=>{store[k]=String(v);}, removeItem:k=>{delete store[k];} },
  supabase:{ createClient:()=>({ auth:{ onAuthStateChange(){}, getSession:async()=>({data:{session:null}}) } }) },
  fetch: () => Promise.reject(new Error('brak sieci w teście'))
};
ctx.globalThis = ctx;
vm.createContext(ctx);
// `let K` / `function recalc` żyją w zasięgu skryptu, nie na globalThis — wystawiamy je jawnie
vm.runInContext(m[1] + '\n;globalThis.__K=K;globalThis.__recalc=recalc;globalThis.__setK=v=>{K=v;};', ctx);

const K = ctx.__K, $ = id => ctx.document.getElementById(id);

Object.entries({ 's-bl':120, 's-mech':110, 's-lak':130, 's-matlak':40, 's-normalia':2,
  's-rabat':0, 's-amort':0, 's-vat':23, 's-ubytek':500, 's-udzial':1000 })
  .forEach(([id, v]) => { $(id).value = String(v); });

K.czesci   = [ { id:1, nrKat:'A1', nazwa:'Błotnik', ilosc:2, cenaNetto:500, rabat:-10, potracenie:5 },   // rabat ze znakiem minus
               { id:2, nrKat:'B2', nazwa:'Lampa',   ilosc:1, cenaNetto:320.55, rabat:0, potracenie:0 } ];
K.robocizna= [ { id:3, opis:'Wymiana błotnika', kategoria:'BL', rodzaj:'W', czasRbg:4.5 },
               { id:4, opis:'Diagnostyka',      kategoria:'EL', rodzaj:'N', czasRbg:1.25 } ];
K.lakier   = [ { id:5, element:'Błotnik', m2:0.8, czasRbg:3, matKwota:0 },      // materiał auto: 40% robocizny
               { id:6, element:'Zderzak', m2:1.2, czasRbg:2, matKwota:150 } ];  // materiał wpisany ręcznie
K.matdod   = [ { id:7, opis:'Normalia', kwota:87.4 } ];
K.podstawa = 'brutto';

// Wartości policzone ręcznie — patrz sekcja „Wyliczenia" w CLAUDE.md
const OCZEKIWANE = {
  sumCz:1175.55,      // 500*2*0.9*0.95 + 320.55
  sumRob:677.5,       // 4.5*120 + 1.25*110  (EL → stawka mechaniczna)
  lakRob:650,         // (3+2)*130
  lakMat:306,         // 3*130*0.4 + 150
  sumLak:956,
  normalia:23.51,     // 2% * 1175.55 (liczone od części)
  sumMatDod:87.4,
  razemNetto:2919.96, // 1175.55 + 677.5 + 956 + 23.51 + 87.4
  vatKw:671.59,
  razemBrutto:3591.55,
  ubytek:500, udzial:1000,
  koncowa:3091.55     // brutto + ubytek − udział własny
};

const wynik = ctx.__recalc();
const bledy = Object.entries(OCZEKIWANE).filter(([k, v]) => wynik[k] !== v);
if (bledy.length) {
  console.error('NIEZGODNE:');
  bledy.forEach(([k, v]) => console.error(`  ${k}: oczekiwano ${v}, jest ${wynik[k]}`));
  process.exit(1);
}
console.log('OK — wszystkie sumy zgodne (' + Object.keys(OCZEKIWANE).length + ' pozycji)');

// --- LakierSystem w obie strony: ref na wierszach, aktualizacja w miejscu zamiast dopisywania ---
// Funkcje top-level skryptu są na globalThis kontekstu; pracujemy na osobnym dokumencie, nie na K z testu sum.
let fail = 0;
const ok = (name, cond, info) => { if (!cond) fail++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + JSON.stringify(info)}`); };
const D = ctx.blankState();
D.czesci = [ { id:1, nazwa:'Zderzak przedni', ilosc:1, cenaNetto:900 } ];
D.lakier = [ { id:11, element:'Zderzak przedni', m2:0, czasRbg:'', matKwota:0 },
             { id:12, element:'Błotnik przedni lewy', m2:0, czasRbg:0, matKwota:0 },
             { id:13, element:'Maska', m2:1.1, czasRbg:2.5, matKwota:0 },     // ma czas → nie jedzie
             { id:14, element:'  ', m2:0, czasRbg:'', matKwota:0 } ];          // bez nazwy → nie jedzie
const out = ctx.buildLakierSystemPayload(D, 'https://kosztorys.katalogsystem.pl/');
ok('do LS: tylko wiersze z nazwą i bez czasu', out.rows.length === 2, out.rows);
ok('do LS: ref = k<sid>-<id> zapisany na wierszu', out.rows[0].ref === `k${D.sid}-11` && D.lakier[0].ref === out.rows[0].ref, out.rows[0]);
ok('do LS: nowa = nazwa jest w Częściach', out.rows[0].nowa === true && out.rows[1].nowa === false, out.rows);
ok('do LS: payload przechodzi przez base64url (polskie znaki)',
  ctx.decodeLakierPayload(ctx.encodeLakierPayload(out)).rows[1].element === 'Błotnik przedni lewy');

const zLS = [ { element:'Zderzak przedni: st. K1R (LE / LE1)', m2:0.8, czasRbg:1.6, ref:out.rows[0].ref },
              { element:'Błotnik przedni lewy: st. I (LE)', m2:0.6, czasRbg:0.8, ref:out.rows[1].ref },
              { element:'Przygotowanie do lakierowania (2-warstw.)', m2:0, czasRbg:2.1, ref:'prep' } ];
const w1 = ctx.mergeLakier(D.lakier, JSON.parse(JSON.stringify(zLS)));
ok('powrót: 2 uzupełnione w miejscu, przygotowanie dopisane', w1.zaktualizowane === 2 && w1.dodane === 1 && D.lakier.length === 5, w1);
ok('powrót: wiersz ma czas i nazwę z LS, kolejność zachowana', D.lakier[0].czasRbg === 1.6 && D.lakier[0].element.startsWith('Zderzak') && D.lakier[0].id === 11, D.lakier[0]);
const w2 = ctx.mergeLakier(D.lakier, JSON.parse(JSON.stringify(zLS)));
ok('ponowna wysyłka: 3 zaktualizowane, 0 dodanych', w2.zaktualizowane === 3 && w2.dodane === 0 && D.lakier.length === 5, w2);
ok('ponowna wysyłka: nic nie jedzie z powrotem do LS (wiersze mają czas)', ctx.buildLakierSystemPayload(D, '').rows.length === 0);
const w3 = ctx.mergeLakier(D.lakier, [ { element:'Dach', m2:1, czasRbg:3, ref:'' } ]);
ok('stary LS bez ref: dopisanie', w3.dodane === 1 && D.lakier.length === 6, w3);

// nowy dokument (resetAll → nowy sid): te same id wierszy, ale stare ref nie mogą trafić w obce wiersze
const N = ctx.blankState();
N.lakier = [ { id:11, element:'Lampa', m2:0, czasRbg:'', matKwota:0 } ];
ctx.buildLakierSystemPayload(N, '');
const w4 = ctx.mergeLakier(N.lakier, JSON.parse(JSON.stringify(zLS.slice(0, 2))));
ok('nowy dokument: stary payload = 0 zaktualizowanych', w4.zaktualizowane === 0 && N.lakier[0].element === 'Lampa', { w4, row:N.lakier[0] });

// --- Rabat ujemny, migracja starych zapisów, opust od całości netto ---
ok('rabatNorm: 10 → −10, −150 → −100, pusty → 0',
  ctx.rabatNorm(10) === -10 && ctx.rabatNorm(-150) === -100 && Object.is(ctx.rabatNorm(''), 0));
const S = ctx.blankState();
S.stawki.rabat = 10; S.czesci = [ { id:1, cenaNetto:100, ilosc:1, rabat:10, potracenie:0 } ];
ctx.migrujRabaty(S);
ok('migracja: stary rabat 10 → −10 (wiersz i stawka)', S.czesci[0].rabat === -10 && S.stawki.rabat === -10, S);
ok('migracja: wartość części bez zmian (100 → 90)', ctx.valCzesc(S.czesci[0]) === 90, ctx.valCzesc(S.czesci[0]));
ctx.migrujRabaty(S);
ok('migracja idempotentna', S.czesci[0].rabat === -10);

$('s-opust').value = '5';            // wpis dodatni → traktowany jak −5
const wo = ctx.__recalc();
ok('opust −5%: kwota od razem netto', wo.opust === -5 && wo.opustKw === -146, wo);   // 2919.96 * −5% = −146.00
ok('opust: netto po opuście, VAT i brutto od kwoty po opuście',
  wo.nettoPoOpuscie === 2773.96 && wo.vatKw === 638.01 && wo.razemBrutto === 3411.97, wo);
ok('opust: kwota końcowa = brutto + ubytek − udział', wo.koncowa === 2911.97, wo);
$('s-opust').value = '0';

// podsumowanie rbg × stawka: naprawcza BL / mechaniczna (EL), lakiernicza; kwoty = sumy bloków
const rb = ctx.__recalc().rbg;
ok('rbg: blacharska 4,5 × 120 = 540', rb.bl.h === 4.5 && rb.bl.st === 120 && rb.bl.kw === 540, rb.bl);
ok('rbg: mechaniczna 1,25 × 110 = 137,5 (EL)', rb.mech.h === 1.25 && rb.mech.st === 110 && rb.mech.kw === 137.5, rb.mech);
ok('rbg: lakiernicza 5 × 130 = 650 (= lakRob)', rb.lak.h === 5 && rb.lak.kw === 650, rb.lak);
const et = ctx.rbgEtykiety(rb);
ok('rbg: dwie grupy naprawcze → dwa pod-wiersze, suma rbg w etykiecie',
  et.napSub.length === 2 && et.nap.includes('5,75 rbg'), et);

// rabat w Stawkach nadpisuje wszystkie wiersze części
$('s-rabat').value = '20';
ctx.onDomyslnaCzesci('rabat', true);
ok('rabat ogólny: wszystkie wiersze dostają −20', K.czesci.every(r => r.rabat === -20) && $('s-rabat').value === -20, K.czesci.map(r => r.rabat));
const wr = ctx.__recalc();
ok('rabat ogólny: suma części przeliczona', wr.sumCz === 1016.44, wr.sumCz);   // 500*2*0.8*0.95 + 320.55*0.8

// numeracja: wzór, licznik, nowy rok
ctx.localStorage.setItem('kosztorys_numeracja', JSON.stringify({ auto:true, wzor:'K/{n}/{rrrr}', n:7, rok:new Date().getFullYear() }));
ok('numeracja: wzór', ctx.numFormat(ctx.loadNum()) === `K/7/${new Date().getFullYear()}`);
ctx.nadajNumer(false);
ok('numeracja: nadanie zwiększa licznik', $('m-nr').value === `K/7/${new Date().getFullYear()}` && ctx.loadNum().n === 8);
ctx.localStorage.setItem('kosztorys_numeracja', JSON.stringify({ auto:true, wzor:'{n}/{rr}', n:40, rok:2001 }));
ok('numeracja: nowy rok → od 1', ctx.loadNum().n === 1 && ctx.numFormat(ctx.loadNum()) === `1/${String(new Date().getFullYear()).slice(2)}`);

// --- Ustawienia: wstępne dane nowego kosztorysu (kosztorys_ustawienia + kosztorys_warsztat) ---
const fab = ctx.blankState();
ok('ustawienia: brak klucza = wartości fabryczne', fab.stawki.bl === 120 && fab.stawki.vat === 23 && fab.podstawa === 'brutto'
  && fab.meta.sporz === '' && fab.podpis1 === '' && fab.warsztat.nazwa === '', fab);
ctx.localStorage.setItem('kosztorys_ustawienia', JSON.stringify({ sporz:'Jan Kowalski', sporzTyp:'Warsztat', podpis:'', podstawa:'netto',
  uwagi:'Formułka', stawki:{ bl:150, mech:-5, lak:'140', matlak:250, normalia:3, vat:23 } }));
ctx.localStorage.setItem('kosztorys_warsztat', JSON.stringify({ nazwa:'Auto-Serwis', adres:'Polna 1', nip:'5260250995' }));
const us = ctx.blankState();
ok('ustawienia: stawki z Ustawień, błędne (mech −5, matlak 250) → fabryczne',
  us.stawki.bl === 150 && us.stawki.lak === 140 && us.stawki.normalia === 3 && us.stawki.mech === 120 && us.stawki.matlak === 40
  && us.stawki.rabat === 0 && us.stawki.udzial === 0, us.stawki);
ok('ustawienia: sporządzający, rodzaj, uwagi, podstawa', us.meta.sporz === 'Jan Kowalski' && us.meta.sporzTyp === 'Warsztat'
  && us.uwagi === 'Formułka' && us.podstawa === 'netto', us);
ok('ustawienia: pusty podpis = imię i nazwisko', us.podpis1 === 'Jan Kowalski', us.podpis1);
ok('ustawienia: warsztat przy rodzaju Warsztat', us.warsztat.nazwa === 'Auto-Serwis' && us.warsztat.nip === '5260250995', us.warsztat);
ctx.localStorage.setItem('kosztorys_ustawienia', JSON.stringify({ sporzTyp:'Rzeczoznawca', stawki:{ bl:150 } }));
ok('ustawienia: rzeczoznawca nie dostaje warsztatu', ctx.blankState().warsztat.nazwa === '');

// zapisane stawki zmieniają sumy NOWEGO kosztorysu (ten sam recalc co ekran/XLSX/wydruk)
const NK = ctx.blankState();
NK.robocizna = [ { id:1, opis:'Prostowanie', kategoria:'BL', rodzaj:'N', czasRbg:2 } ];
ctx.__setK(NK); ctx.writeDomFromState();
const wn = ctx.__recalc();
ok('ustawienia: nowy kosztorys liczy robociznę stawką z Ustawień (2 × 150)', wn.sumRob === 300, wn.sumRob);

// import pliku ustawień: walidacja i rozpoznanie pliku
ok('import: plik kosztorysu odrzucony', !!ctx.ustImportDane({ meta:{}, stawki:{} }).err);
const rok = new Date().getFullYear();
const imp = ctx.ustImportDane({ v:1, src:'kosztorys-ustawienia', ustawienia:{ sporz:'Anna', podstawa:'cokolwiek', stawki:{ vat:'abc', bl:99 } },
  warsztat:{ nazwa:'W', adres:'A', nip:'526-025-09-95' }, numeracja:{ auto:true, wzor:'X/{n}', n:12, rok:rok-1 } });
ok('import: dobre pola wchodzą, błędne pominięte', imp.u.sporz === 'Anna' && imp.u.stawki.bl === 99
  && imp.bad.includes('podstawa') && imp.bad.includes('vat'), imp);
ok('import: NIP same cyfry, licznik z innego roku → 1', imp.w.nip === '5260250995' && imp.c.n === 1 && imp.c.auto === true && imp.c.wzor === 'X/{n}', imp);

if (fail) { console.error(`\n✗ ${fail} błędów`); process.exit(1); }
