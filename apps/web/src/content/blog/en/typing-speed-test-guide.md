---
title: "What Is a Good Typing Speed? WPM by Percentile"
description: "Typing speed percentiles from 168,000 typists, WPM requirements by job, and how gross WPM, net WPM and accuracy are calculated. Is 110 WPM good?"
pubDate: 2026-08-16
updatedDate: 2026-11-14
relatedTool: typing-speed-test
relatedToolCategory: utility
relatedToolName: "Typing Speed Test"
image: "/images/blog/typing-speed-test.avif"
imageWebp: "/images/blog/typing-speed-test.webp"
imageAlt: "Hands typing on a laptop keyboard during a words-per-minute test"
imageWidth: 1200
imageHeight: 627

---

A good typing speed is anything above about 50 WPM, the average in the largest public typing study. In that study of 168,000 volunteers, 60 WPM beat 69% of participants and 80 WPM beat 91%. A speed of 110 WPM is faster than 99.6% of them.

## Typing speed percentiles

The data comes from Dhakal et al. (2018), "Observations on Typing from 136 Million Keystrokes", by researchers at Aalto University and the University of Cambridge. Participants transcribed 15 English sentences in an online test. The paper reports a mean of 51.56 WPM with a standard deviation of 20.2.

The percentiles below were computed from the study's published participant file (168,594 rows, column `AVG_WPM_15`). Its mean is 50.7 WPM, close to the figure in the paper.

| Level | WPM range | Share of typists |
|---|---|---|
| Slow | under 26 | bottom 10% |
| Below average | 26 to 35 | 10th to 25th percentile |
| Average | 35 to 64 | middle 50% (median 48) |
| Above average | 64 to 79 | 75th to 90th percentile |
| Fast | 79 to 103 | top 10% |
| Very fast | over 103 | top 1% |

The paper's own cut-offs match: its "fast typists" are the top 10%, above about 78 WPM, and its "slow typists" are the bottom 10%, below about 26 WPM.

## Is 40, 60, 80 or 110 WPM good?

| Speed | Faster than | How rare |
|---|---|---|
| 30 WPM | 16% of typists | 84% are faster |
| 40 WPM | 34% | 66% are faster |
| 50 WPM | 53% | about the average |
| 60 WPM | 69% | 1 in 3 types this fast or faster |
| 70 WPM | 82% | 1 in 6 |
| 80 WPM | 91% | 1 in 11 |
| 90 WPM | 96% | 1 in 26 |
| 100 WPM | 98.6% | 1 in 72 |
| 110 WPM | 99.6% | 1 in 247 |
| 120 WPM | 99.9% | 1 in 991 |
| 130 WPM | 99.97% | 46 of 168,594 people |

- **Is 40 WPM good?** It is below the median, but it meets the 40 WPM minimum for US federal clerk-typist jobs.
- **Is 60 WPM good?** Yes. It is faster than about two thirds of the study's participants.
- **Is 80 WPM good?** Yes. It sits just inside the top 10%, the group the paper labels fast typists.
- **Is 110 WPM good?** Yes, it is exceptional. Only 680 of 168,594 participants averaged 110 WPM or more.
- **Is 150 WPM possible?** One participant averaged over 150 WPM across all 15 sentences. The paper notes that the fastest typists reach 120 WPM or more.

The sample has limits. Participants were self-selected visitors to a typing-test website, mostly teenagers and young adults from the US. They copied short, memorised sentences, which is faster than composing new text. Participants who had taken a typing course averaged about 5 WPM more than those who had not.

## WPM requirements by job

| Role | Requirement | Source |
|---|---|---|
| US federal Clerk-Typist (GS-2 to GS-4), Office Automation Clerk or Assistant | 40 WPM | US Office of Personnel Management |
| US federal Data Transcriber | 20 WPM at GS-2, 25 WPM at GS-3 and GS-4 | US Office of Personnel Management |
| US federal Clerk-Stenographer | 40 WPM typing plus 80 WPM (GS-3/4) or 120 WPM (GS-5) dictation | US Office of Personnel Management |
| Russian typist, category I (машинистка I категории) | over 200 keystrokes per minute, roughly 40 WPM | Russian Ministry of Labour qualification handbook |
| Registered Professional Reporter (court reporter) | 180, 200 and 225 WPM at 95% accuracy, on a stenotype machine | National Court Reporters Association |

OPM measures typing speed on a 5-minute sample with three or fewer errors. Court reporting speeds count spoken words captured on a stenotype keyboard, so they are not comparable with QWERTY test results. Private employers set their own thresholds.

## How WPM is calculated

**One word equals five characters.** Spaces and punctuation count as characters. The convention lets a test compare texts with short and long words fairly. The Aalto study uses the same definition: "one word consists of any five characters".

**Gross (raw) WPM** = all typed characters ÷ 5 ÷ minutes. Errors are not subtracted.

**Net WPM** removes errors. Two conventions are common:

1. Gross WPM minus uncorrected errors per minute. One wrong word left in a 1-minute test costs 1 WPM.
2. Only the characters of correctly typed words are counted, then divided by 5 and by the minutes.

**Accuracy** = correct characters ÷ all typed characters × 100.

A worked example: 300 characters typed in one minute with 4 uncorrected errors gives 60 gross WPM. Under the first convention, net speed is 56 WPM.

In the Aalto data, the average participant left 1.17% of characters wrong after corrections. Ninety percent of participants left fewer than 2.66% errors. The typical final text was about 99% correct.

## Phone typing for comparison

A follow-up study by the same group (Palin et al., 2019) tested 37,370 volunteers on mobile phones. They averaged 36.2 WPM with 2.3% uncorrected errors. That is about 15 WPM slower than the keyboard average above.

To place a personal result in these tables, the [Typing Speed Test](/utility/typing-speed-test/) reports net WPM, raw WPM and accuracy separately.

## Sources

- Dhakal, V., Feit, A. M., Kristensson, P. O., Oulasvirta, A. (2018). [Observations on Typing from 136 Million Keystrokes](https://userinterfaces.aalto.fi/136Mkeystrokes/). CHI 2018, [doi:10.1145/3173574.3174220](https://doi.org/10.1145/3173574.3174220). Percentiles computed from the dataset's `metadata_participants.txt`.
- Palin, K., Feit, A. M., Kim, S., Kristensson, P. O., Oulasvirta, A. (2019). [How do People Type on Mobile Devices? Observations from a Study with 37,000 Volunteers](https://userinterfaces.aalto.fi/typing37k/). MobileHCI 2019.
- US Office of Personnel Management: [Group Coverage Qualification Standard for Clerical and Administrative Support Positions](https://www.opm.gov/policy-data-oversight/classification-qualifications/general-schedule-qualification-standards/tabs/group-standards/)
- National Court Reporters Association: [Registered Professional Reporter](https://www.ncra.org/certification/NCRA-Certifications/registered-professional-reporter)
- Квалификационный справочник должностей руководителей, специалистов и других служащих (Ministry of Labour of Russia, Resolution No. 37 of 21.08.1998), [section «Машинистка»](https://base.garant.ru/180422/3e22e51c74db8e0b182fad67b502e640/)
- Speed Typing Online: [Typing equations](https://www.speedtypingonline.com/typing-equations) (gross and net WPM convention)
