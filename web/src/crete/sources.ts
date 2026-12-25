// Where the facts about the cable and the plant's last running days come from, read on
// 25 December 2026. More in docs/atherinolakkos-trend.md.

export interface Source {
  /** What the source is used for, in our own words. */
  fact: string;
  name: string;
  href: string;
  note?: string;
}

export const SOURCES: readonly Source[] = [
  {
    fact: "The cable carried its first power on 24 May 2025 and began trial operation.",
    name: "Balkan Green Energy News, 26 May 2025, reporting the grid operator IPTO",
    href: "https://balkangreenenergynews.com/greece-launches-attica-crete-subsea-power-interconnector/",
  },
  {
    fact: "It is rated at 1,000 MW, runs 335 km under the sea and fed Crete from Attica from May 2025.",
    name: "Ariadne Interconnection, the IPTO company that built it",
    href: "https://www.ariadne-interconnection.gr/en",
  },
  {
    fact: "It comes ashore at Pachi in Attica and at Korakia on Crete, the two ends drawn on the map.",
    name: "IPTO, project page",
    href: "https://www.admie.gr/en/erga/erga-diasyndeseis/ilektriki-diasyndesi-kritis-attikis",
  },
  {
    fact: "The trial period ended on 8 November 2025.",
    name: "ADMIE Holding, nine-month results 2025 (PDF)",
    href: "https://athens.euronext.com/sites/default/files/hermes_3/2025-12/en/2d6d31ba-f8f8-411b-ad31-baf8f8411b37/1396_8655_2025_English_2.pdf",
  },
  {
    fact: "From 17 December 2025, IPTO says, two cables and renewables met Crete's demand without its thermal units. The older cable dates from 2021.",
    name: "Reporter.gr, 19 December 2025",
    href: "https://www.reporter.gr/eidhseis/epicheirhseis/energy/661248-i-diasyndesi-kritis-attikis-esvise-ta-fougara-gia-tin-paragogi-ilektrikis-energeias-stin-kriti",
    note: "in Greek",
  },
  {
    fact: "The last unit to switch off that day was at Atherinolakkos. Only this local site gives the detail.",
    name: "Creta One, 18 December 2025",
    href: "https://cretaone.gr/mazoyt-telos-stin-kriti-sti-nea-epochi-ton-kalodion-me-ilektriko-reyma-choris-rypogona-foygara/",
    note: "in Greek",
  },
  {
    fact: "A second local paper reports that the plant stopped feeding the grid and moved to reserve.",
    name: "Voice of Lasithi, 17 December 2025",
    href: "https://www.fonilasithiou.gr/2025/12/17/ekleise-o-ais-atherinolakkou/",
    note: "in Greek",
  },
];
