# Null test at 20 empty sites (M4.5, PLAN.md 4.9 V3)

Estimates for 2024, 500 m wind, the same pipeline and gates as for real sources. Pass mark: no site passes every gate.

**20 of 20 sites ran. 0 passed every gate.**

| site | region | stratum | days used | gates failed | estimate t/yr |
|---|---|---|---|---|---|
| ph-null-01 Tripoli, Greece | europe | far | 157 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 4569 |
| ph-null-02 Dumfries, United Kingdom | europe | far | 34 | too_few_days,poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 5294 |
| ph-null-03 Nevers, France | europe | far | 66 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 2424 |
| ph-null-04 Lovec, Bulgaria | europe | far | 133 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 0 |
| ph-null-05 Olbia, Italy | europe | far | 181 | source_offset,lifetime_out_of_range | 25811 |
| ph-null-06 Diekirch, Luxembourg | europe | shadow | 61 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 10625 |
| ph-null-07 Aosta, Italy | europe | shadow | 109 | poor_fit,source_offset,lifetime_out_of_range | 11968 |
| ph-null-08 Vila Real, Portugal | europe | shadow | 140 | source_offset,low_signal_to_noise | 9154 |
| ph-null-09 Appenzell, Switzerland | europe | shadow | 49 | lifetime_out_of_range | 35830 |
| ph-null-10 Soro, Denmark | europe | shadow | 108 | poor_fit,source_offset,low_signal_to_noise | 5104 |
| ph-null-11 Kanab, United States of America | us | far | 193 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 1589 |
| ph-null-12 Superior, United States of America | us | far | 132 | poor_fit,low_signal_to_noise | 34676 |
| ph-null-13 Big Spring, United States of America | us | far | 216 | source_offset,low_signal_to_noise | 27957 |
| ph-null-14 Walla Walla, United States of America | us | far | 143 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 7027 |
| ph-null-15 Mendocino, United States of America | us | far | 184 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 6165 |
| ph-null-16 Faribault, United States of America | us | shadow | 135 | poor_fit,source_offset,low_signal_to_noise | 17427 |
| ph-null-17 Marion, United States of America | us | shadow | 145 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 7693 |
| ph-null-18 Brunswick, United States of America | us | shadow | 147 | poor_fit,lifetime_out_of_range,low_signal_to_noise | 10186 |
| ph-null-19 Plattsburgh, United States of America | us | shadow | 111 | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 5261 |
| ph-null-20 Newport, United States of America | us | shadow | 158 | poor_fit,low_signal_to_noise | 44861 |

## Gates failed, count of sites

| gate | sites |
|---|---|
| too_few_days | 1 |
| poor_fit | 16 |
| source_offset | 16 |
| lifetime_out_of_range | 14 |
| low_signal_to_noise | 17 |

## By stratum

| region | stratum | sites | passed all gates | mean gates failed |
|---|---|---|---|---|
| europe | far | 5 | 0 | 3.8 |
| europe | shadow | 5 | 0 | 2.6 |
| us | far | 5 | 0 | 3.2 |
| us | shadow | 5 | 0 | 3.2 |

## Verdict and comparison with the 100 m wind

**PASS** by the criteria fixed before the run:

- PASS: all 20 sites have a complete estimate and none passes every gate.
- FAIL: one site or more passes every gate. It counts whatever a later look at the site finds.
- NO RESULT: a site has no estimate, another method or wind level, or a day without wind that had wind at 100 m. No report is written then.
- Failing `too_few_days` alone counts as rejected, and such sites are named, because they say nothing about the other gates.
- Gate counts, near misses (one gate failed) and changes since 100 m are described, not judged.
- No gate, constant, site or wind level changes because of this result alone.

| | 100 m | 500 m |
|---|---|---|
| sites that pass every gate (false positives) | 0 | 0 |
| which | none | none |
| 95% upper bound of the rate | 14% | 14% |
| sites that fail too_few_days | 1 | 1 |
| sites that fail poor_fit | 16 | 16 |
| sites that fail source_offset | 17 | 16 |
| sites that fail lifetime_out_of_range | 16 | 14 |
| sites that fail low_signal_to_noise | 14 | 17 |

Near misses at 500 m (one gate failed): ph-null-09. Rejected by too_few_days alone: none.

| site | gates failed 100 m | gates failed 500 m | t/yr 100 m | t/yr 500 m |
|---|---|---|---|---|
| ph-null-01 Tripoli, Greece | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 2537 | 4569 |
| ph-null-02 Dumfries, United Kingdom | too_few_days,poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | too_few_days,poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 0 | 5294 |
| ph-null-03 Nevers, France | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 4477 | 2424 |
| ph-null-04 Lovec, Bulgaria | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 0 | 0 |
| ph-null-05 Olbia, Italy | source_offset,lifetime_out_of_range | source_offset,lifetime_out_of_range | 38154 | 25811 |
| ph-null-06 Diekirch, Luxembourg | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 2865 | 10625 |
| ph-null-07 Aosta, Italy | poor_fit,source_offset,lifetime_out_of_range | poor_fit,source_offset,lifetime_out_of_range | 9810 | 11968 |
| ph-null-08 Vila Real, Portugal | source_offset,lifetime_out_of_range | source_offset,low_signal_to_noise | 11470 | 9154 |
| ph-null-09 Appenzell, Switzerland | poor_fit,lifetime_out_of_range,low_signal_to_noise | lifetime_out_of_range | 5839 | 35830 |
| ph-null-10 Soro, Denmark | poor_fit,source_offset,low_signal_to_noise | poor_fit,source_offset,low_signal_to_noise | 3613 | 5104 |
| ph-null-11 Kanab, United States of America | poor_fit,source_offset,lifetime_out_of_range | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 2992 | 1589 |
| ph-null-12 Superior, United States of America | poor_fit,low_signal_to_noise | poor_fit,low_signal_to_noise | 3497 | 34676 |
| ph-null-13 Big Spring, United States of America | source_offset,lifetime_out_of_range,low_signal_to_noise | source_offset,low_signal_to_noise | 11021 | 27957 |
| ph-null-14 Walla Walla, United States of America | poor_fit,source_offset,lifetime_out_of_range | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 7938 | 7027 |
| ph-null-15 Mendocino, United States of America | poor_fit,source_offset,lifetime_out_of_range | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 7449 | 6165 |
| ph-null-16 Faribault, United States of America | poor_fit,source_offset,low_signal_to_noise | poor_fit,source_offset,low_signal_to_noise | 6273 | 17427 |
| ph-null-17 Marion, United States of America | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 3417 | 7693 |
| ph-null-18 Brunswick, United States of America | poor_fit,lifetime_out_of_range,low_signal_to_noise | poor_fit,lifetime_out_of_range,low_signal_to_noise | 5821 | 10186 |
| ph-null-19 Plattsburgh, United States of America | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | poor_fit,source_offset,lifetime_out_of_range,low_signal_to_noise | 5739 | 5261 |
| ph-null-20 Newport, United States of America | source_offset,low_signal_to_noise | poor_fit,low_signal_to_noise | 7014 | 44861 |
