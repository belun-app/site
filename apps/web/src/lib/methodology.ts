/**
 * Data behind /methodology/ and /ru/methodology/: every worked example on those pages
 * is computed here, at build time, by the same engines the calculators run, so a
 * number on the methodology page cannot drift away from what the tool shows.
 *
 * `CHECKED` is the date the formulas, constants and rounding of these engines were
 * last compared with the cited sources. Change it only after such a check.
 */

import { calculateBmi } from "@belun/tool-engines/math/bmi-calculator";
import { calculateBodyFat } from "@belun/tool-engines/math/body-fat-calculator";
import { calculateRunway } from "@belun/tool-engines/math/burn-rate-calculator";
import {
  KCAL_PER_KG,
  calculateCalories,
  weeklyChangeKg,
} from "@belun/tool-engines/math/calorie-calculator";
import {
  calculateCompoundInterest,
  depositTax,
} from "@belun/tool-engines/math/compound-interest-calculator";
import { calculateDiscount } from "@belun/tool-engines/math/discount-calculator";
import { calculateLoan } from "@belun/tool-engines/math/loan-calculator";
import { calculateMortgage } from "@belun/tool-engines/math/mortgage-calculator";
import { calculateOvulation } from "@belun/tool-engines/math/ovulation-calculator";
import { calculateDueDate } from "@belun/tool-engines/math/pregnancy-due-date-calculator";
import { calculateSalary } from "@belun/tool-engines/math/salary-to-hourly-calculator";
import { US_RATES_SOURCE, calculateSalesTax } from "@belun/tool-engines/math/sales-tax-calculator";
import { calculateSleep } from "@belun/tool-engines/math/sleep-calculator";
import { calculateTimeCard } from "@belun/tool-engines/math/time-card-calculator";
import { calculateTip } from "@belun/tool-engines/math/tip-calculator";

/** Date the engines below were last compared with their sources (ISO). */
export const CHECKED = "2026-12-01";

/** First publication of the methodology page; the fallback when git has no date. */
export const PUBLISHED = "2026-12-01";

/** Calculators the page covers: anchor id = tool slug. */
export const COVERED = [
  { category: "math", slug: "bmi-calculator" },
  { category: "math", slug: "body-fat-calculator" },
  { category: "math", slug: "calorie-calculator" },
  { category: "math", slug: "pregnancy-due-date-calculator" },
  { category: "math", slug: "ovulation-calculator" },
  { category: "math", slug: "sleep-calculator" },
  { category: "math", slug: "loan-calculator" },
  { category: "math", slug: "mortgage-calculator" },
  { category: "math", slug: "compound-interest-calculator" },
  { category: "math", slug: "salary-to-hourly-calculator" },
  { category: "math", slug: "sales-tax-calculator" },
  { category: "math", slug: "time-card-calculator" },
  { category: "math", slug: "tip-calculator" },
  { category: "math", slug: "discount-calculator" },
  { category: "math", slug: "burn-rate-calculator" },
  { category: "convert", slug: "currency-converter" },
] as const;

/** The engine's source file in the public tool-engines repository. */
export function engineUrl(category: string, slug: string): string {
  return `https://github.com/belun-app/tool-engines/blob/main/src/${category}/${slug}.ts`;
}

export { US_RATES_SOURCE };

/** Worked examples, computed by the engines. Dates are ISO strings. */
export function methodologyExamples() {
  const bmi = calculateBmi(70, 175);
  const bodyFat = calculateBodyFat({
    sex: "male",
    age: 35,
    heightCm: 180,
    weightKg: 85,
    neckCm: 39,
    waistCm: 94,
    hipCm: 0,
  });
  const calories = calculateCalories(30, "female", 165, 60, "moderate");
  const calorieWeekly = {
    kcalPerKg: KCAL_PER_KG,
    mild: weeklyChangeKg(250),
    full: weeklyChangeKg(500),
  };
  const bmiEdge = calculateBmi(76.5, 175);
  const due28 = calculateDueDate({ method: "lmp", date: "2026-03-02", cycleLength: 28 });
  const due35 = calculateDueDate({ method: "lmp", date: "2026-03-02", cycleLength: 35 });
  const dueIvf5 = calculateDueDate({ method: "ivf-day5", date: "2026-03-20" });
  const ovulation28 = calculateOvulation({ lastPeriod: "2026-03-02", cycleLength: 28 }).cycles[0];
  const ovulation35 = calculateOvulation({ lastPeriod: "2026-03-02", cycleLength: 35 }).cycles[0];
  const sleep = calculateSleep({ mode: "bedtime", time: "07:00" }).options;
  const loanEn = calculateLoan(10000, 7, 3);
  const loanRu = calculateLoan(500000, 18, 3);
  const mortgage = calculateMortgage({
    homePrice: 350000,
    downPayment: 70000,
    annualRatePct: 6.5,
    years: 30,
    annualPropertyTax: 3600,
    annualHomeInsurance: 1400,
  });
  const compoundEn = calculateCompoundInterest(10000, 5, 10, 12, 0);
  const compoundRu = calculateCompoundInterest(2000000, 20, 1, 12, 0);
  const depositKeyRate = 21;
  const deposit = depositTax(compoundRu.schedule, depositKeyRate);
  const salaryEn = calculateSalary({
    amount: 75000,
    period: "annual",
    hoursPerWeek: 40,
    daysPerWeek: 5,
    holidaysPerYear: 10,
    vacationDaysPerYear: 15,
  });
  const salaryRu = calculateSalary({
    amount: 120000,
    period: "monthly",
    hoursPerWeek: 40,
    daysPerWeek: 5,
    holidaysPerYear: 14,
    vacationDaysPerYear: 20,
  });
  const salesTaxAdd = calculateSalesTax(50, 8.25, "add");
  const salesTaxRemove = calculateSalesTax(107.25, 7.25, "remove");
  const vatAdd = calculateSalesTax(10000, 22, "add");
  const vatRemove = calculateSalesTax(10000, 22, "remove");
  const day = (start: string, end: string) => ({
    in1: start,
    out1: end,
    in2: "",
    out2: "",
    breakMinutes: 30,
  });
  const timeCard = calculateTimeCard([day("08:00", "19:30"), day("09:00", "17:30")], {
    payRate: 20,
    overtimeMultiplier: 1.5,
    dailyOvertimeAfter: 8,
    weeklyOvertimeAfter: 40,
    roundTo: 0,
  });
  const timeCardRu = calculateTimeCard(
    [
      { in1: "08:00", out1: "19:00", in2: "", out2: "", breakMinutes: 60 },
      { in1: "09:00", out1: "21:00", in2: "", out2: "", breakMinutes: 60 },
    ],
    {
      payRate: 400,
      overtimeMultiplier: 1.5,
      overtimeTierMultiplier: 2,
      overtimeTierHours: 2,
      dailyOvertimeAfter: 8,
      weeklyOvertimeAfter: 40,
      roundTo: 0,
    },
  );
  const mortgagePmi = calculateMortgage({
    homePrice: 350000,
    downPayment: 35000,
    annualRatePct: 6.5,
    years: 30,
    pmiAnnualRatePct: 0.5,
  });
  const mortgageRu = calculateMortgage({
    homePrice: 6000000,
    downPayment: 1200000,
    annualRatePct: 18,
    years: 20,
  });
  const tip = calculateTip(85.4, 18, 3);
  const tipRu = calculateTip(6400, 10, 4);
  const discount = calculateDiscount(120, 25, 10);
  const discountRu = calculateDiscount(5000, 30, 10);
  const runway = calculateRunway(600000, 20000, 80000);
  const runwayRu = calculateRunway(3000000, 200000, 500000);

  return {
    bmi,
    bmiEdge,
    bodyFat,
    calories,
    calorieWeekly,
    due28,
    due35,
    dueIvf5,
    ovulation28,
    ovulation35,
    sleep,
    loanEn,
    loanRu,
    mortgage,
    mortgagePmi,
    mortgageRu,
    compoundEn,
    compoundRu,
    depositKeyRate,
    deposit,
    salaryEn,
    salaryRu,
    salesTaxAdd,
    salesTaxRemove,
    vatAdd,
    vatRemove,
    timeCard,
    timeCardRu,
    tip,
    tipRu,
    discount,
    discountRu,
    runway,
    runwayRu,
  };
}
