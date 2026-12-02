/**
 * Texts the words-to-minutes reference tables are measured on. Public domain (Lincoln's
 * Bliss copy, Carroll 1865, the US Code) or written for this page (the results update,
 * whose company and figures are made up).
 */
export interface SpeechSample {
  id: string;
  title: string;
  kind: string;
  text: string;
}

export const SPEECH_SAMPLES: readonly SpeechSample[] = [
  {
    id: "alice",
    title: "Alice's Adventures in Wonderland, opening",
    kind: "Story",
    text: "Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, “and what is the use of a book,” thought Alice “without pictures or conversations?” So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her. There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!” (when she thought it over afterwards, it occurred to her that she ought to have wondered at this, but at the time it all seemed quite natural); but when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet, for it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it, and burning with curiosity, she ran across the field after it, and fortunately was just in time to see it pop down a large rabbit-hole under the hedge.",
  },
  {
    id: "gettysburg",
    title: "Gettysburg Address",
    kind: "Speech",
    text: "Four score and seven years ago our fathers brought forth on this continent, a new nation, conceived in Liberty, and dedicated to the proposition that all men are created equal. Now we are engaged in a great civil war, testing whether that nation, or any nation so conceived and so dedicated, can long endure. We are met on a great battle-field of that war. We have come to dedicate a portion of that field, as a final resting place for those who here gave their lives that that nation might live. It is altogether fitting and proper that we should do this. But, in a larger sense, we can not dedicate -- we can not consecrate -- we can not hallow -- this ground. The brave men, living and dead, who struggled here, have consecrated it, far above our poor power to add or detract. The world will little note, nor long remember what we say here, but it can never forget what they did here. It is for us the living, rather, to be dedicated here to the unfinished work which they who fought here have thus far so nobly advanced. It is rather for us to be here dedicated to the great task remaining before us -- that from these honored dead we take increased devotion to that cause for which they gave the last full measure of devotion -- that we here highly resolve that these dead shall not have died in vain -- that this nation, under God, shall have a new birth of freedom -- and that government of the people, by the people, for the people, shall not perish from the earth.",
  },
  {
    id: "statute",
    title: "17 U.S.C. § 107, fair use",
    kind: "Statute",
    text: "Notwithstanding the provisions of sections one hundred six and one hundred six A, the fair use of a copyrighted work, including such use by reproduction in copies or phonorecords or by any other means specified by that section, for purposes such as criticism, comment, news reporting, teaching (including multiple copies for classroom use), scholarship, or research, is not an infringement of copyright. In determining whether the use made of a work in any particular case is a fair use the factors to be considered shall include the purpose and character of the use, including whether such use is of a commercial nature or is for nonprofit educational purposes; the nature of the copyrighted work; the amount and substantiality of the portion used in relation to the copyrighted work as a whole; and the effect of the use upon the potential market for or value of the copyrighted work. The fact that a work is unpublished shall not itself bar a finding of fair use if such finding is made upon consideration of all the above factors.",
  },
  {
    id: "results",
    title: "Quarterly results update (made-up figures)",
    kind: "Numbers",
    text: "Good morning. Revenue for Q3 2026 came in at $48.6 million, up 12.4% from $43.2 million in 2025. Gross margin reached 61.8%, against 58.3% a year ago. We added 1,250 customers and now serve 18,400 in 37 countries. Churn fell to 2.1%. Operating costs were $17,350,000, of which $6.4M went to R&D. Cash stood at $112 million on September 30, 2026. Our largest order, signed on August 14, was worth $3.75 million over 5 years. Headcount grew from 412 to 468. For Q4 we expect revenue of $51 million to $53 million and a margin of 62%. At 10:30 we will take questions; the line is open until 11:15.",
  },
  {
    id: "plain",
    title: "Wedding toast (written for this page)",
    kind: "Toast",
    text: "Good evening. For those who do not know me, I am the one who lent Sam a tent in the first year of college and never got it back. I bring it up because that tent is where this story starts. It rained for two days. The poles broke. Anna came by with a roll of tape and a pan of hot soup, and Sam, who had not stopped talking since we got there, had nothing to say at all. I knew right then. He called me that night and said he had met a girl who could fix things. She has been doing it ever since, and so has he. They fix each other's bad days. They fix dinner for half the street. So please stand up, take your glass, and drink with me to two people who make the rest of us feel at home. To Anna and Sam.",
  },
];
