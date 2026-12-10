# Demo-documenten Electro Technics (FICTIEF)

Fictieve test-documenten voor Brent, voor het prototype van de offertestudio (meetstaat-import en koppeling aan componenten). Alle namen, adressen, projectnummers, prijzen en teksten zijn verzonnen. Ze volgen de **structuur** van de echte dossiers (kolomindeling, nummering, aard van de opmeting, indeling van het lastenboek), niet de inhoud. Er staat geen echte klantdata, geen leveranciersprijs en geen marge in.

Hoort bij: de uitbreiding op de briefing van Brent (Briefing_Offertestudio_Brent_Uitbreiding_ElectroTechnics_09122026.pdf).

## Twee fictieve projecten, twee kolomindelingen

| | Project A | Project B |
|---|---|---|
| Naam | Residentie Wilgenhof (16 appartementen, 1 handelsruimte, parking), nr DEMO-2026-001 | Kantoorgebouw Demohof (renovatie en uitbreiding), nr DEMO-2026-002 |
| Meetstaat | `DEMO_MS_Elektriciteit_Residentie_Wilgenhof_layoutA.xlsx` (sheet "Artikellijst_volledig") | `DEMO_MS_Elektriciteit_Kantoorgebouw_Demohof_layoutB.xlsx` (sheet "Meetstaat") |
| Lastenboek | `DEMO_LB_ELEK_Residentie_Wilgenhof.pdf` + `.md` (15 pagina's) | `DEMO_LB_ELEK_Kantoorgebouw_Demohof.pdf` + `.md` (13 pagina's) |
| Verwacht resultaat | `DEMO_verwacht_layoutA.csv` | `DEMO_verwacht_layoutB.csv` |

Elk lastenboek hoort bij de meetstaat van hetzelfde project. Project A en B zijn bewust verschillend, zodat de configureerbare kolommenmapping met twee echte indelingen getest kan worden.

### Layout A (woningbouw, genummerd in hoofdstuk, rubriek, artikel)
Header op rij 3, data vanaf rij 4. Kolommen:
- A: niveau (1 = hoofdstuk, 2 = rubriek, 3 tot 5 = artikel en onderdelen)
- B Hfdstk, C Rubriek, D Artikel: postnummer in drie stukken (bv. `71.`, `71.11.`, `71.11.100.`)
- E: omschrijving (kolom "kop 4"; "kop 5" is leeg, de tekst loopt visueel door in F)
- G "meetchar": aard van de opmeting (`FH`, `VH`, `PM`)
- H "meetcode": eenheid (`st`, `m`)
- I tot L: hoeveelheid per gebouwdeel (rij 1 en 2 noemen de gebouwdelen en het aantal woongelegenheden: Appartementen 16, Handelsruimte 1, Parking 1, Algemene delen 1). Kolomhoofd L heet net als I "Hoeveelheid type 1": een dubbele naam, zoals in het origineel.
- M: hoeveelheid totaal, `=SUM(I:L)`
- N: eenheidsprijs (leeg, in te vullen door de aannemer)
- O: subtotaal, `=M*N`

Bewuste eigenaardigheden: hoofdstukregels hebben een totaalformule in kolom N (niet O); twee groepsregels hebben `=IF(ISBLANK(...),"",...)` in kolom N; PM-regels hebben geen hoeveelheid; titelregels hebben geen enkele waarde in de hoeveelheidskolommen.

### Layout B (renovatie, aannemersversie)
Titelblok in rij 1 tot 3, header op rij 4 (kolommen K tot P), data vanaf rij 5. Kolommen:
- A: hoofdstuknummer (alleen op de hoofdstukregel; C bevat dan de hoofdstuktitel), bv. 0, 3, 4, 70, 71
- C: postnummer (`70.21.01`), D: omschrijving, E: extra omschrijving (bv. "NAAR", ruimte of type)
- G en I: kabeltype en doorsnede (alleen bij voedingskabels)
- K "HOEV": hoeveelheid, `-` bij pro memorie
- L "EH": eenheid (`stuk`, `m1`, `G.P.` voor globale prijs, `P.M.`)
- M "AARD": `F.H.` (forfaitaire hoeveelheid)
- N "E.P.": eenheidsprijs (leeg, `------` bij P.M.), O "E.P. IN LETTERS": leeg
- P "TOTAAL": `=N*K`
- Onderaan: totaal excl. btw `=SUM(P6:P..)`, btw 21% `=SUM(P../100*21)`, totaal incl. btw

Bewuste eigenaardigheden: veel lijnen hebben **geen eigen postnummer** en horen bij het postnummer erboven (bv. de lijnen onder `70.22.01` of `71.10.01`); titelregels hebben ook een formule `=N*K` in kolom P; hoofdstukken staan in kolom A, posten in kolom C.

## Mix van gevulde en lege lijnen
Alle eenheidsprijzen zijn leeg, behalve een paar bewust ingevulde testprijzen (herkenbaar aan ronde nepbedragen, zonder enige link met echte prijzen):
- Layout A: 70.01.102. (10), 71.11.100. (20), 71.41.100. (30), 74.11. (40), 72.11. (50)
- Layout B: HVB-K (100), kWh meters (40), enkele stopcontacten (10), dubbele stopcontacten (20), wisselschakelaars (30)
Daarnaast zijn er lijnen zonder hoeveelheid (pro memorie) en titelregels. Formules zijn herberekend, dus ook een bibliotheek die alleen opgeslagen waarden leest, ziet cijfers.

## Aantallen
- Layout A: 119 dataregels: 50 lijnen met hoeveelheid (FH of VH), 21 pro-memorielijnen, 48 titel- en groepsregels.
- Layout B: 139 dataregels: 69 lijnen met hoeveelheid (inclusief G.P.), 17 pro-memorielijnen, 53 titel- en groepsregels.

## Het lastenboek
Zelfde nummering als de meetstaat van hetzelfde project: elke genummerde post in de meetstaat heeft een artikel in het lastenboek met hetzelfde nummer en dezelfde titel. Per artikel: meting (eenheid), aard van de overeenkomst, materiaal en specificaties, toepassing, een merkreferentie met "of gelijkwaardig" waar dat past, en uitvoeringsbepalingen op rubriekniveau. Layout A volgt een bestek in de stijl "70.11.100. titel |FH|st"; layout B volgt de stijl "bijzondere technische bepalingen" met "Meting/prijsopgave" en genummerde subartikelen (bv. 71.10.01.01), plus een bijlage met de lijnen per post.

De betekenis van de codes in deze demo: FH (F.H.) = forfaitaire hoeveelheid, VH (V.H.) = verrekenbare hoeveelheid, PM (P.M.) = pro memorie, G.P. = globale prijs. De echte dossiers gebruiken ook "SOG"; die code komt in de demo niet voor omdat de betekenis niet bevestigd is.

## Opnieuw genereren
`python3 build_demo.py` (gebruikt `demo_data_a.py` en `demo_data_b.py`; Python met openpyxl en reportlab, plus LibreOffice om formules te herberekenen). Meetstaat en lastenboek komen uit dezelfde data, daarom zijn de posten één op één gelijk.
