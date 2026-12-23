import type {
  ClaimAge,
  MarketCase,
  RetirementEngineInputs,
  RetirementStrategy,
} from "./types";

export type EngineStatus = "GREEN" | "YELLOW" | "RED" | "NOT TESTED" | "INVALID INPUT";

export type ProjectionYear = {
  year: number;
  alexAge: number;
  darleneAge: number;
  marketReturn: number;
  inflation: number;
  coreOpening: number;
  /** Return earned on the balance left after the start-of-year withdrawal. */
  coreReturn: number;
  /** Balance available for the year's withdrawal (the opening balance; withdrawals come out first). */
  preWithdrawalCore: number;
  livingExpenses: number;
  mortgage: number;
  healthcare: number;
  alexSocialSecurity: number;
  darleneSocialSecurity: number;
  /** Pension before tax; fixed nominal amount. */
  pension: number;
  earnedIncome: number;
  netCashNeed: number;
  grossWithdrawal: number;
  /** Withdrawal taxes plus Social Security and pension taxes. */
  taxes: number;
  /** Tax on 85% of Social Security (the maximum taxable share), before any savings withdrawal. */
  socialSecurityTax: number;
  /** Tax on the full pension, before any savings withdrawal. */
  pensionTax: number;
  contingencyOpening: number;
  contingencyUsed: number;
  coreEnding: number;
  contingencyEnding: number;
  totalEnding: number;
  unfundedGap: number;
  /** Partial income diagnostic, not ACA MAGI. */
  magiProxy: number;
  surplusNotReinvested: number;
};

export type ScenarioSummary = {
  strategy: RetirementStrategy;
  retirementAge: number;
  retirementYear: number;
  startingAssets: number;
  firstYearLivingPlusMortgage: number;
  firstYearHealthcare: number;
  firstYearEarnedIncome: number;
  firstYearGrossWithdrawal: number;
  minimumTotalBalance: number;
  endingBalanceAtTarget: number | null;
  targetPlanningAge: number;
  maximumPlanningAge: number;
  endingBalanceAt95: number | null;
  endingBalanceAt100: number | null;
  firstUnfundedAge: number | null;
  firstUnfundedAgeAfterTarget: number | null;
  firstUnfundedYearAfterTarget: number | null;
  fullHorizonMaximumUnfundedGap: number;
  warnings: string[];
  endingBalanceAtMaximum: number;
  maximumUnfundedGap: number;
  /** Planned yearly spending outside mortgage and healthcare, in living-cost base-year dollars. */
  plannedLivingBudget: number;
  /** Largest such budget with no shortfall through the main planning age; null if none works or inputs are incomplete. */
  affordableLivingBudget: number | null;
  /** Planned minus affordable budget. Positive is a shortage, negative is room to spare. */
  yearlyGap: number | null;
  status: EngineStatus;
  interpretation: string;
  projection: ProjectionYear[];
};

export type StressTestSummary = {
  name: string;
  healthcareMultiplier: number;
  inflation: number;
  summary: ScenarioSummary;
};

export type RetirementEngineResult = {
  selected: ScenarioSummary;
  ageComparison: ScenarioSummary[];
  strategyComparison: ScenarioSummary[];
  stressTests: StressTestSummary[];
  bridgeGrossWages: number;
  bridgeNetWages: number;
  bridgeHealthcareCost: number;
  bridgeEffectiveAnnualValue: number;
  acaFamilyTotal: number;
  alexPreMedicareCost: number;
  combinedMedicareCost: number;
  healthcareTolerance: number | null;
};

type ScenarioOverrides = {
  healthcareMultiplier?: number;
  inflationPct?: number;
  taxPct?: number;
  oneTimeExpense?: number;
  childSupport?: number;
  childSupportEndYear?: number | null;
  forceSequenceReturns?: boolean;
  socialSecurityCutPct?: number;
  livingBudget?: number;
};

type ScenarioCase = {
  returnPct: number;
  inflationPct: number;
  taxPct: number;
  healthcareMultiplier: number;
  sequence: boolean;
};

const RETIREMENT_AGES = [55, 56, 57, 58, 59, 60];
/** Maximum share of Social Security benefits subject to federal income tax. */
const SOCIAL_SECURITY_TAXABLE_SHARE = 0.85;

/**
 * Federal income tax, married filing jointly, tax year 2027 (IR-2026-133 and Rev. Proc. 2026-35).
 * Every amount is indexed by the scenario's inflation. State tax is not modeled.
 */
const FEDERAL_TAX_YEAR = 2027;
const FEDERAL_JOINT_BRACKETS: ReadonlyArray<{ upTo: number; rate: number }> = [
  { upTo: 25_600, rate: 0.10 },
  { upTo: 104_050, rate: 0.12 },
  { upTo: 218_250, rate: 0.22 },
  { upTo: 416_650, rate: 0.24 },
  { upTo: 529_100, rate: 0.32 },
  { upTo: 793_650, rate: 0.35 },
  { upTo: Infinity, rate: 0.37 },
];
const FEDERAL_JOINT_DEDUCTION = 33_200;
const FEDERAL_AGE_65_DEDUCTION = 1_700;

type TaxSegment = { upTo: number; rate: number };

function finite(value: number, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function nonNegative(value: number) {
  return Math.max(0, finite(value));
}

function asRate(percent: number) {
  return finite(percent) / 100;
}

/** Plain-language yearly gap in living-cost base-year dollars. */
export function yearlyGapText(summary: ScenarioSummary) {
  if (summary.yearlyGap === null) return summary.status === "RED" ? "More than the whole budget" : "Not tested";
  if (Math.abs(summary.yearlyGap) < 1) return "None";
  return summary.yearlyGap > 0 ? `${formatModelMoney(summary.yearlyGap)} short` : `${formatModelMoney(-summary.yearlyGap)} to spare`;
}

function strategyMath(strategy: RetirementStrategy): Exclude<RetirementStrategy, "age60"> {
  return strategy === "age60" ? "full" : strategy;
}

/**
 * The model's retirement age N means the first full year without pay is the year Alex turns N,
 * so full-time pay ends on December 31 of the year before, when he is still N - 1.
 */
export function stopDateLabel(retirementAge: number, alexBirthYear: number) {
  return `End of ${alexBirthYear + retirementAge - 1} (age ${retirementAge - 1})`;
}

export function strategyLabel(strategy: RetirementStrategy) {
  switch (strategy) {
    case "bridge":
      return "Bridge job";
    case "contract":
      return "Contract work";
    case "stress":
      return "Combined D stress";
    case "age60":
      return "Latest stop date fallback";
    default:
      return "Full retirement";
  }
}

export function marketCaseLabel(marketCase: MarketCase) {
  switch (marketCase) {
    case "conservative":
      return "Conservative";
    case "sequence":
      return "Sequence stress";
    default:
      return "Base";
  }
}

export function claimAgeLabel(age: ClaimAge) {
  return `Age ${age}`;
}

export function acaFamilyTotal(input: RetirementEngineInputs) {
  return Math.max(0, nonNegative(input.acaFamilyGrossPremium) - nonNegative(input.acaFamilySubsidyEstimate)) + nonNegative(input.acaFamilyOutOfPocket);
}

export function alexPreMedicareCost(input: RetirementEngineInputs) {
  return nonNegative(input.alexSingleNetPremium) + nonNegative(input.alexSingleOutOfPocket);
}

export function combinedMedicareCost(input: RetirementEngineInputs) {
  return nonNegative(input.darleneMedicareAnnualCost) + nonNegative(input.alexMedicareAnnualCost);
}

export function bridgeGrossWages(input: RetirementEngineInputs) {
  return nonNegative(input.bridgeHoursPerWeek) * nonNegative(input.bridgeHourlyPay) * nonNegative(input.bridgeWeeksPerYear);
}

export function bridgeNetWages(input: RetirementEngineInputs) {
  return bridgeGrossWages(input) * (1 - Math.min(99.9999, Math.max(0, finite(input.bridgeTaxPct))) / 100);
}

export function bridgeHealthcareCost(input: RetirementEngineInputs) {
  return nonNegative(input.bridgeEmployeePlusSpousePremium) + nonNegative(input.bridgeOutOfPocket);
}

export function bridgeEffectiveAnnualValue(input: RetirementEngineInputs) {
  return bridgeNetWages(input) + acaFamilyTotal(input) - bridgeHealthcareCost(input) - nonNegative(input.bridgeCommutingCosts);
}

function scenarioCase(input: RetirementEngineInputs, strategy: RetirementStrategy, marketCase: MarketCase, overrides: ScenarioOverrides = {}): ScenarioCase {
  const mathStrategy = strategyMath(strategy);
  const sequence = overrides.forceSequenceReturns || mathStrategy === "stress" || marketCase === "sequence";
  const returnPct = sequence
    ? finite(input.stressNormalReturnPct)
    : marketCase === "conservative"
      ? finite(input.conservativeReturnPct)
      : finite(input.baseReturnPct);
  const inflationPct = overrides.inflationPct ?? (sequence
    ? finite(input.stressInflationPct)
    : marketCase === "conservative"
      ? finite(input.conservativeInflationPct)
      : finite(input.baseInflationPct));
  const taxPct = overrides.taxPct ?? (sequence
    ? nonNegative(input.stressTaxPct)
    : marketCase === "conservative"
      ? nonNegative(input.conservativeTaxPct)
      : nonNegative(input.baseTaxPct));
  return {
    returnPct,
    inflationPct,
    taxPct,
    healthcareMultiplier: overrides.healthcareMultiplier ?? (sequence ? Math.max(0, finite(input.stressHealthcareMultiplier, 1)) : 1),
    sequence,
  };
}

/**
 * Tax as segments of yearly income. The flat method is one segment. The bracket method starts with
 * the untaxed standard deduction. Conservative and stress cases raise bracket tax in the same
 * proportion as their saved flat rates (for example 25% over 20% is 1.25 times the tax).
 */
function taxSegments(input: RetirementEngineInputs, scenario: ScenarioCase, year: number, alexAge: number, darleneAge: number): TaxSegment[] {
  const scenarioRate = Math.min(99.9999, Math.max(0, scenario.taxPct)) / 100;
  if (input.taxMethod !== "brackets") return [{ upTo: Infinity, rate: scenarioRate }];
  const index = Math.pow(1 + asRate(scenario.inflationPct), Math.max(0, year - FEDERAL_TAX_YEAR));
  const baseRate = nonNegative(input.baseTaxPct) / 100;
  const caseMultiplier = baseRate > 0 ? Math.min(2.5, Math.max(1, scenarioRate / baseRate)) : 1;
  const deduction = (FEDERAL_JOINT_DEDUCTION + FEDERAL_AGE_65_DEDUCTION * (Number(alexAge >= 65) + Number(darleneAge >= 65))) * index;
  return [
    { upTo: deduction, rate: 0 },
    ...FEDERAL_JOINT_BRACKETS.map((bracket) => ({ upTo: deduction + bracket.upTo * index, rate: bracket.rate * caseMultiplier })),
  ];
}

function taxOn(segments: TaxSegment[], income: number) {
  let tax = 0;
  let from = 0;
  for (const segment of segments) {
    if (income <= from) break;
    tax += (Math.min(income, segment.upTo) - from) * segment.rate;
    from = segment.upTo;
  }
  return tax;
}

/** Withdrawal needed so that `net` is left after its own tax, stacked on top of other income. */
function grossUp(segments: TaxSegment[], otherIncome: number, net: number) {
  let remaining = net;
  let gross = 0;
  let from = otherIncome;
  for (const segment of segments) {
    if (remaining <= 0) break;
    if (segment.upTo <= from) continue;
    const keepRate = 1 - segment.rate;
    const room = segment.upTo - from;
    if (remaining <= room * keepRate) return gross + remaining / keepRate;
    gross += room;
    remaining -= room * keepRate;
    from = segment.upTo;
  }
  return gross;
}

function marketReturn(input: RetirementEngineInputs, scenario: ScenarioCase, yearIndex: number) {
  if (!scenario.sequence || yearIndex >= 4) return asRate(scenario.returnPct);
  const returns = [input.stressYear0ReturnPct, input.stressYear1ReturnPct, input.stressYear2ReturnPct, input.stressYear3ReturnPct];
  return asRate(finite(returns[yearIndex] ?? scenario.returnPct, scenario.returnPct));
}

/**
 * Pre-retirement return. The conservative case grows at its own lower rate. Base and the
 * sequence/stress cases grow at the base rate: their stress is the return sequence that starts
 * in the retirement year, not a lower accumulation path.
 */
function accumulationReturnPct(input: RetirementEngineInputs, scenario: ScenarioCase, marketCase: MarketCase) {
  return !scenario.sequence && marketCase === "conservative" ? finite(input.conservativeReturnPct) : finite(input.baseReturnPct);
}

/**
 * Current assets compound to the retirement year, and each year's saving is added at year end
 * and earns returns in the following years (future value of an annuity).
 */
export function coreAssetsAtRetirement(input: RetirementEngineInputs, retirementAge: number, returnPct = input.baseReturnPct) {
  const retirementYear = input.alexBirthYear + retirementAge;
  const years = Math.max(0, retirementYear - input.asOfYear);
  const rate = asRate(returnPct);
  const savingGrowth = Math.abs(rate) < 1e-12 ? years : (Math.pow(1 + rate, years) - 1) / rate;
  return nonNegative(input.coreAssets) * Math.pow(1 + rate, years) + nonNegative(input.annualSaving) * savingGrowth;
}

function selectedBenefit(benefits: Record<ClaimAge, number>, claimAge: ClaimAge) {
  return nonNegative(benefits[claimAge]);
}

/** Benefits are entered in as-of-year dollars and rise with the scenario's inflation, like COLA. */
function socialSecurityAnnual(input: RetirementEngineInputs, person: "alex" | "darlene", claimAge: ClaimAge, age: number, year: number, inflationPct: number) {
  if (![62, 67, 70].includes(claimAge) || age < claimAge) return 0;
  const monthly = selectedBenefit(person === "alex" ? input.alexSocialSecurity : input.darleneSocialSecurity, claimAge);
  return monthly * 12 * Math.pow(1 + asRate(inflationPct), Math.max(0, year - input.asOfYear));
}

/** Conservative: the pension never rises with inflation. */
function pensionAnnual(input: RetirementEngineInputs, alexAge: number) {
  return alexAge >= input.pensionStartAge ? nonNegative(input.pensionMonthlyBenefit) * 12 : 0;
}

function healthcareAnnual(input: RetirementEngineInputs, strategy: RetirementStrategy, alexAge: number, year: number, inflationPct: number, multiplier: number) {
  const bridgeActive = strategyMath(strategy) === "bridge" && alexAge >= input.bridgeStartingAge && alexAge <= input.bridgeEndingAge;
  const healthcareGrowth = asRate(inflationPct + finite(input.healthcareExtraGrowthPct));
  const growthFactor = Math.pow(1 + healthcareGrowth, year - input.healthcareCostBaseYear);
  if (bridgeActive) {
    // The job covers Alex and Darlene until she reaches Medicare. From then on her Medicare cost is added.
    const darleneMedicare = year >= input.darleneMedicareStartYear ? nonNegative(input.darleneMedicareAnnualCost) * Math.max(0, multiplier) : 0;
    return (bridgeHealthcareCost(input) + darleneMedicare) * growthFactor;
  }
  const baseCost = year >= input.alexMedicareStartYear
    ? combinedMedicareCost(input)
    : year >= input.darleneMedicareStartYear
      ? alexPreMedicareCost(input) + nonNegative(input.darleneMedicareAnnualCost)
      : acaFamilyTotal(input);
  return baseCost * growthFactor * Math.max(0, multiplier);
}

/**
 * Bridge pay and contract income are entered in as-of-year dollars and rise with the scenario's
 * inflation from the as-of year, the same price basis as Social Security, so their value is not
 * frozen in the years between the as-of year and retirement.
 */
function earnedIncomeAnnual(input: RetirementEngineInputs, strategy: RetirementStrategy, alexAge: number, inflationPct: number, year: number) {
  const mathStrategy = strategyMath(strategy);
  const darleneIncome = nonNegative(input.darleneNetWages);
  const inflationFactor = Math.pow(1 + asRate(inflationPct), Math.max(0, year - input.asOfYear));
  const bridgeIncome = mathStrategy === "bridge" && alexAge >= input.bridgeStartingAge && alexAge <= input.bridgeEndingAge
    ? bridgeNetWages(input) * inflationFactor
    : 0;
  const contractIncome = mathStrategy === "contract" ? nonNegative(input.contractIncomeAfterTax) * inflationFactor : 0;
  const projectIncome = input.projectIncomeEndYear === null || year <= input.projectIncomeEndYear
    ? nonNegative(input.projectIncomeAfterTax) : 0;
  return darleneIncome + bridgeIncome + contractIncome + projectIncome;
}

/** Income already taxed elsewhere, used only to place withdrawals in the right brackets. */
function otherTaxableIncome(input: RetirementEngineInputs, strategy: RetirementStrategy, alexAge: number, earnedIncome: number, inflationPct: number, year: number) {
  const inflationFactor = Math.pow(1 + asRate(inflationPct), Math.max(0, year - input.asOfYear));
  const bridgeActive = strategyMath(strategy) === "bridge" && alexAge >= input.bridgeStartingAge && alexAge <= input.bridgeEndingAge;
  const bridgeWithheld = bridgeActive ? (bridgeGrossWages(input) - bridgeNetWages(input)) * inflationFactor : 0;
  const darleneWithheld = Math.max(0, nonNegative(input.darleneGrossWages) - nonNegative(input.darleneNetWages));
  return earnedIncome + bridgeWithheld + darleneWithheld;
}

function interpretation(summary: Omit<ScenarioSummary, "interpretation" | "plannedLivingBudget" | "affordableLivingBudget" | "yearlyGap">) {
  if (summary.status === "INVALID INPUT" || summary.status === "NOT TESTED") {
    return `${summary.status}: ${summary.warnings.join(" ")} Displayed cash flows are incomplete, not a retirement-readiness result.`;
  }
  const main = `through main planning age ${summary.targetPlanningAge}`;
  const tail = summary.firstUnfundedAgeAfterTarget === null
    ? ` Separate long-life checks continue through age ${summary.maximumPlanningAge}.`
    : ` A separate later-life shortfall first appears at age ${summary.firstUnfundedAgeAfterTarget} (${summary.firstUnfundedYearAfterTarget}).`;
  if (summary.status === "RED") {
    return `Money first runs short at age ${summary.firstUnfundedAge}. The largest single-year shortfall is ${formatModelMoney(summary.maximumUnfundedGap)} in future dollars, ${main}.${tail}`;
  }
  return `No modeled shortfall ${main}; ending aggregate assets ${summary.status === "YELLOW" ? "fall below" : "retain at least"} 25% of starting core assets. This retained heuristic is not a validated or segregated liquid reserve.${tail}`;
}

export function formatModelMoney(amount: number | null) {
  if (amount === null) return "n.a.";
  const absolute = Math.abs(finite(amount));
  const value = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(absolute);
  return amount < 0 ? `−${value}` : value;
}

/** Yearly spending outside mortgage and healthcare that the plan expects, in living-cost base-year dollars. */
function plannedLivingBudget(input: RetirementEngineInputs) {
  // Current medical costs inside the spending run rate are removed once, because the healthcare
  // phases model retirement medical costs separately. The permanent adjustment then applies
  // to the remaining non-mortgage, non-medical spending.
  const nonMortgageNonMedical = Math.max(0, nonNegative(input.normalizedSpending) - nonNegative(input.annualMortgagePayment) - nonNegative(input.currentMedicalInSpending));
  return nonMortgageNonMedical * (1 - Math.min(100, Math.max(0, finite(input.permanentSpendingAdjustmentPct))) / 100);
}

/** Runs one scenario and works out the yearly gap in today's dollars. */
function runScenario(
  input: RetirementEngineInputs,
  displayStrategy: RetirementStrategy,
  retirementAge: number,
  marketCase: MarketCase,
  overrides: ScenarioOverrides = {},
): ScenarioSummary {
  const summary = projectScenario(input, displayStrategy, retirementAge, marketCase, overrides);
  const planned = plannedLivingBudget(input);
  const incomplete = { ...summary, plannedLivingBudget: planned, affordableLivingBudget: null, yearlyGap: null };
  if (summary.status === "INVALID INPUT" || summary.status === "NOT TESTED") return incomplete;
  const lasts = (livingBudget: number) => projectScenario(input, displayStrategy, retirementAge, marketCase, { ...overrides, livingBudget }).maximumUnfundedGap <= 1;
  if (!lasts(0)) return incomplete;
  let low = 0;
  let high = Math.max(10_000, planned * 2);
  for (let i = 0; i < 40 && lasts(high); i += 1) { low = high; high *= 2; }
  while (high - low > 0.01 && high - low > high * 1e-12) {
    const middle = (low + high) / 2;
    if (lasts(middle)) low = middle; else high = middle;
  }
  return { ...summary, plannedLivingBudget: planned, affordableLivingBudget: low, yearlyGap: planned - low };
}

function projectScenario(
  input: RetirementEngineInputs,
  displayStrategy: RetirementStrategy,
  retirementAge: number,
  marketCase: MarketCase,
  overrides: ScenarioOverrides = {},
): Omit<ScenarioSummary, "plannedLivingBudget" | "affordableLivingBudget" | "yearlyGap"> {
  const strategy = strategyMath(displayStrategy);
  const activeCase = scenarioCase(input, strategy, marketCase, overrides);
  const retirementYear = input.alexBirthYear + retirementAge;
  const startingAssets = coreAssetsAtRetirement(input, retirementAge, accumulationReturnPct(input, activeCase, marketCase));
  const maximumAge = Math.min(100, Math.max(retirementAge, Math.round(finite(input.maximumPlanningAge, 100))));
  const targetAge = finite(input.targetPlanningAge, 90);
  const adjustedNonMortgageSpending = overrides.livingBudget ?? plannedLivingBudget(input);
  const socialSecurityCut = Math.min(100, nonNegative(overrides.socialSecurityCutPct ?? 0)) / 100;
  const projections: ProjectionYear[] = [];
  let core = startingAssets;
  let contingency = input.useLifeInsurance ? nonNegative(input.lifeInsuranceCashValue) : 0;

  for (let age = retirementAge; age <= maximumAge; age += 1) {
    const yearIndex = age - retirementAge;
    const year = input.alexBirthYear + age;
    const darleneAge = year - input.darleneBirthYear;
    const returnRate = marketReturn(input, activeCase, yearIndex);
    const inflationRate = asRate(activeCase.inflationPct);
    const inflationFactor = Math.pow(1 + inflationRate, year - input.livingCostBaseYear);
    const childSupportAmount = overrides.childSupport ?? (strategy === "stress" ? input.stressExtraChildSupport : input.additionalChildSupport);
    const childSupportEndYear = "childSupportEndYear" in overrides ? overrides.childSupportEndYear : (strategy === "stress" ? input.stressChildSupportEndYear : input.childSupportEndYear);
    const childSupport = childSupportEndYear != null && year <= childSupportEndYear ? nonNegative(childSupportAmount) : 0;
    const oneTimeExpense = overrides.oneTimeExpense ?? (strategy === "stress" && age === retirementAge ? input.oneTimeUnexpectedExpense : 0);
    const workCosts = strategy === "bridge" && age >= input.bridgeStartingAge && age <= input.bridgeEndingAge ? nonNegative(input.bridgeCommutingCosts) : 0;
    const livingExpenses = adjustedNonMortgageSpending * inflationFactor + childSupport * inflationFactor + workCosts + (age === retirementAge ? nonNegative(oneTimeExpense) : 0);
    // The payoff year is the last year with payments and is counted as a full year (conservative).
    const mortgage = year <= Math.round(nonNegative(input.mortgagePayoffYear)) ? nonNegative(input.annualMortgagePayment) : 0;
    const healthcare = healthcareAnnual(input, strategy, age, year, activeCase.inflationPct, activeCase.healthcareMultiplier);
    const payableShare = year >= input.socialSecurityCutYear ? 1 - socialSecurityCut : 1;
    const alexSocialSecurity = payableShare * socialSecurityAnnual(input, "alex", input.alexClaimAge, age, year, activeCase.inflationPct);
    const darleneSocialSecurity = payableShare * socialSecurityAnnual(input, "darlene", input.darleneClaimAge, darleneAge, year, activeCase.inflationPct);
    const earnedIncome = earnedIncomeAnnual(input, strategy, age, activeCase.inflationPct, year);
    const pension = pensionAnnual(input, age);
    const coreOpening = core;
    const segments = taxSegments(input, activeCase, year, age, darleneAge);
    // Wages and other income are entered after tax, but with brackets they use up the low rates first.
    const priorIncome = input.taxMethod === "brackets" ? otherTaxableIncome(input, strategy, age, earnedIncome, activeCase.inflationPct, year) : 0;
    // Conservative: up to 85% of Social Security can be federally taxable; tax that full share.
    const taxableBenefits = (alexSocialSecurity + darleneSocialSecurity) * SOCIAL_SECURITY_TAXABLE_SHARE;
    const fixedIncome = priorIncome + taxableBenefits + pension;
    const fixedIncomeTax = taxOn(segments, fixedIncome) - taxOn(segments, priorIncome);
    const pensionTax = taxableBenefits + pension > 0 ? fixedIncomeTax * pension / (taxableBenefits + pension) : 0;
    const socialSecurityTax = fixedIncomeTax - pensionTax;
    const withdrawalTax = (withdrawal: number) => taxOn(segments, fixedIncome + withdrawal) - taxOn(segments, fixedIncome);
    const netCashNeed = Math.max(0, livingExpenses + mortgage + healthcare + socialSecurityTax + pensionTax - alexSocialSecurity - darleneSocialSecurity - pension - earnedIncome);
    const grossWithdrawal = netCashNeed > 0 ? grossUp(segments, fixedIncome, netCashNeed) : 0;
    // Conservative timing: the year's withdrawal comes out at the start of the year, so it earns no return.
    const preWithdrawalCore = coreOpening;
    const withdrawnFromCore = Math.min(preWithdrawalCore, grossWithdrawal);
    const coreAfterWithdrawal = preWithdrawalCore - withdrawnFromCore;
    const coreReturn = coreAfterWithdrawal * returnRate;
    const taxes = withdrawalTax(grossWithdrawal) + socialSecurityTax + pensionTax;
    const netFundedByCore = withdrawnFromCore - withdrawalTax(withdrawnFromCore);
    const contingencyOpening = contingency;
    const contingencyUsed = Math.min(contingencyOpening, Math.max(0, netCashNeed - netFundedByCore));
    const coreEnding = Math.max(0, coreAfterWithdrawal + coreReturn);
    const contingencyEnding = Math.max(0, contingencyOpening - contingencyUsed);
    const totalEnding = coreEnding + contingencyEnding;
    const unfundedGap = Math.max(0, netCashNeed - netFundedByCore - contingencyUsed);

    projections.push({
      year,
      alexAge: age,
      darleneAge,
      marketReturn: returnRate,
      inflation: inflationRate,
      coreOpening,
      coreReturn,
      preWithdrawalCore,
      livingExpenses,
      mortgage,
      healthcare,
      alexSocialSecurity,
      darleneSocialSecurity,
      pension,
      earnedIncome,
      netCashNeed,
      grossWithdrawal,
      taxes,
      socialSecurityTax,
      pensionTax,
      contingencyOpening,
      contingencyUsed,
      coreEnding,
      contingencyEnding,
      totalEnding,
      unfundedGap,
      magiProxy: Math.min(preWithdrawalCore, grossWithdrawal) + alexSocialSecurity + darleneSocialSecurity + pension + earnedIncome - nonNegative(input.darleneNetWages) + nonNegative(input.darleneGrossWages),
      surplusNotReinvested: Math.max(0, alexSocialSecurity + darleneSocialSecurity + pension + earnedIncome - socialSecurityTax - pensionTax - livingExpenses - mortgage - healthcare),
    });

    core = coreEnding;
    contingency = contingencyEnding;
  }

  const targetProjection = projections.find((row) => row.alexAge === targetAge);
  const maximumProjection = projections.at(-1)!;
  const mainProjection = projections.filter((row) => row.alexAge <= targetAge);
  const minimumTotalBalance = mainProjection.length ? Math.min(...mainProjection.map((row) => row.totalEnding)) : 0;
  const maximumUnfundedGap = Math.max(0, ...mainProjection.map((row) => row.unfundedGap));
  const firstTailGap = projections.find((row) => row.alexAge > targetAge && row.unfundedGap > 1);
  const warnings = validateRetirementInputs(input);
  const invalid = warnings.length > 0;
  const supportAmount = overrides.childSupport ?? (strategy === "stress" ? input.stressExtraChildSupport : input.additionalChildSupport);
  const supportEndYear = "childSupportEndYear" in overrides ? overrides.childSupportEndYear : (strategy === "stress" ? input.stressChildSupportEndYear : input.childSupportEndYear);
  if (supportAmount > 0 && supportEndYear == null) warnings.push("Child-support end calendar year is unset; support is excluded until confirmed.");
  if (!targetProjection) warnings.push("Main planning age is outside the modeled retirement years.");
  const status: EngineStatus = invalid ? "INVALID INPUT" : warnings.length ? "NOT TESTED" : maximumUnfundedGap > 1
    ? "RED"
    : targetProjection!.totalEnding < startingAssets * 0.25 ? "YELLOW" : "GREEN";
  const summaryWithoutInterpretation = {
    strategy: displayStrategy,
    retirementAge,
    retirementYear,
    startingAssets,
    firstYearLivingPlusMortgage: projections[0].livingExpenses + projections[0].mortgage,
    firstYearHealthcare: projections[0].healthcare,
    firstYearEarnedIncome: projections[0].earnedIncome,
    firstYearGrossWithdrawal: projections[0].grossWithdrawal,
    minimumTotalBalance,
    endingBalanceAtTarget: targetProjection?.totalEnding ?? null,
    targetPlanningAge: targetAge,
    maximumPlanningAge: maximumAge,
    endingBalanceAt95: projections.find((row) => row.alexAge === 95)?.totalEnding ?? null,
    endingBalanceAt100: projections.find((row) => row.alexAge === 100)?.totalEnding ?? null,
    firstUnfundedAge: mainProjection.find((row) => row.unfundedGap > 1)?.alexAge ?? null,
    firstUnfundedAgeAfterTarget: firstTailGap?.alexAge ?? null,
    firstUnfundedYearAfterTarget: firstTailGap?.year ?? null,
    fullHorizonMaximumUnfundedGap: Math.max(0, ...projections.map((row) => row.unfundedGap)),
    warnings,
    endingBalanceAtMaximum: maximumProjection.totalEnding,
    maximumUnfundedGap,
    status,
    projection: projections,
  };
  return { ...summaryWithoutInterpretation, interpretation: interpretation(summaryWithoutInterpretation) };
}

function stressTestSummaries(input: RetirementEngineInputs) {
  const age = input.selectedStrategy === "age60" ? 60 : Math.min(60, Math.max(55, Math.round(finite(input.retirementAge, 59))));
  const tests: Array<{ name: string; multiplier: number; overrides?: ScenarioOverrides }> = [
    { name: "Base core plan", multiplier: 1 },
    { name: "Healthcare at 125%", multiplier: 1.25, overrides: { healthcareMultiplier: 1.25 } },
    { name: "Healthcare at 150%", multiplier: 1.5, overrides: { healthcareMultiplier: 1.5 } },
    { name: "Healthcare at 175%", multiplier: 1.75, overrides: { healthcareMultiplier: 1.75 } },
    { name: "Healthcare at 200%", multiplier: 2, overrides: { healthcareMultiplier: 2 } },
    { name: "High inflation", multiplier: 1, overrides: { inflationPct: input.stressInflationPct } },
    { name: "One-time unexpected expense", multiplier: 1, overrides: { oneTimeExpense: input.oneTimeUnexpectedExpense, forceSequenceReturns: false } },
    { name: "Extended child support", multiplier: 1, overrides: { childSupport: input.stressExtraChildSupport, childSupportEndYear: input.stressChildSupportEndYear } },
    { name: "Combined D stress", multiplier: Math.max(0, input.stressHealthcareMultiplier), overrides: { forceSequenceReturns: true, healthcareMultiplier: input.stressHealthcareMultiplier } },
    { name: "Social Security cut", multiplier: 1, overrides: { socialSecurityCutPct: input.socialSecurityCutPct } },
  ];

  return tests.map((test) => {
    const overrides = { ...(test.overrides ?? {}) };
    const summary = test.name === "One-time unexpected expense"
      ? runScenario(input, "full", age, "base", { ...overrides, oneTimeExpense: input.oneTimeUnexpectedExpense })
      : test.name === "Extended child support"
        ? runScenario(input, "full", age, "base", { ...overrides, childSupport: input.stressExtraChildSupport, childSupportEndYear: input.stressChildSupportEndYear })
        : test.name === "Combined D stress"
          ? runScenario(input, "stress", age, "sequence", overrides)
          : runScenario(input, "full", age, "base", overrides);
    return {
      name: test.name,
      healthcareMultiplier: test.multiplier,
      inflation: summary.projection[0]?.inflation ?? 0,
      summary,
    };
  });
}

export function validateRetirementInputs(input: RetirementEngineInputs): string[] {
  const warnings: string[] = [];
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === "number" && !Number.isFinite(value)) warnings.push(`${key} must be finite.`);
  }
  if (input.darleneMedicareStartYear > input.alexMedicareStartYear) warnings.push("This healthcare phase model requires the spouse Medicare start year to be no later than the primary start year.");
  if (!["full", "bridge", "contract", "stress", "age60"].includes(input.selectedStrategy)) warnings.push("Select a supported retirement strategy.");
  if (!["base", "conservative", "sequence"].includes(input.selectedMarketCase)) warnings.push("Select a supported market case.");
  if (!Number.isInteger(input.retirementAge) || input.retirementAge < 55 || input.retirementAge > 60) warnings.push("Retirement age must be 55–60.");
  if (![62, 67, 70].includes(input.alexClaimAge) || ![62, 67, 70].includes(input.darleneClaimAge)) warnings.push("Social Security claim ages must be 62, 67 or 70; unsupported ages are not assigned another benefit.");
  if (input.taxMethod !== "flat" && input.taxMethod !== "brackets") warnings.push("Select a supported tax method.");
  if (input.healthcareExtraGrowthPct < -5 || input.healthcareExtraGrowthPct > 15) warnings.push("Healthcare growth above inflation must be from -5 to 15 points.");
  if (input.socialSecurityCutPct < 0 || input.socialSecurityCutPct > 100) warnings.push("The Social Security cut must be 0–100%.");
  if (!Number.isInteger(input.socialSecurityCutYear)) warnings.push("The Social Security cut year must be a whole calendar year.");
  if (!Number.isInteger(input.pensionStartAge) || input.pensionStartAge < 55 || input.pensionStartAge > 100) warnings.push("Pension start age must be 55–100.");
  if (!Number.isInteger(input.maximumPlanningAge) || input.maximumPlanningAge < (input.selectedStrategy === "age60" ? 60 : input.retirementAge) || input.maximumPlanningAge > 100) warnings.push("Maximum modeled age must be from retirement age to 100.");
  if (!Number.isInteger(input.targetPlanningAge) || input.targetPlanningAge < 55 || input.targetPlanningAge > 100) warnings.push("Main planning age must be 55–100.");
  for (const tax of [input.baseTaxPct, input.conservativeTaxPct, input.stressTaxPct, input.bridgeTaxPct]) {
    if (tax < 0 || tax >= 100) warnings.push("Withdrawal tax rates must be at least 0 and below 100%.");
  }
  for (const rate of [input.baseReturnPct, input.conservativeReturnPct, input.stressNormalReturnPct, input.stressYear0ReturnPct, input.stressYear1ReturnPct, input.stressYear2ReturnPct, input.stressYear3ReturnPct, input.baseInflationPct, input.conservativeInflationPct, input.stressInflationPct]) {
    if (rate <= -100) warnings.push("Return and inflation rates must exceed -100%.");
  }
  for (const year of [input.livingCostBaseYear, input.healthcareCostBaseYear, input.projectIncomeEndYear, input.childSupportEndYear, input.stressChildSupportEndYear]) {
    if (year !== null && !Number.isInteger(year)) warnings.push("Price-base and supplied end years must be whole calendar years.");
  }
  return warnings;
}

export function runRetirementEngine(input: RetirementEngineInputs): RetirementEngineResult {
  const selectedAge = input.selectedStrategy === "age60" ? 60 : Math.min(60, Math.max(55, Math.round(finite(input.retirementAge, 59))));
  const selectedStrategy = input.selectedStrategy;
  const selected = runScenario(input, selectedStrategy, selectedAge, input.selectedMarketCase);
  const comparisonStrategy = selectedStrategy === "age60" ? "full" : selectedStrategy;
  const ageComparison = RETIREMENT_AGES.map((age) => runScenario(input, comparisonStrategy, age, input.selectedMarketCase));
  const strategyComparison: ScenarioSummary[] = [
    runScenario(input, "full", selectedAge, "base"),
    runScenario(input, "bridge", selectedAge, "base"),
    runScenario(input, "contract", selectedAge, "base"),
    runScenario(input, "stress", selectedAge, "sequence"),
    runScenario(input, "age60", 60, "base"),
  ];
  const stressTests = stressTestSummaries(input);
  const passingHealthcare = stressTests.slice(0, 5).filter((test) => ["GREEN", "YELLOW"].includes(test.summary.status) && test.summary.maximumUnfundedGap <= 1);
  return {
    selected,
    ageComparison,
    strategyComparison,
    stressTests,
    healthcareTolerance: passingHealthcare.length ? acaFamilyTotal(input) * passingHealthcare.at(-1)!.healthcareMultiplier : null,
    bridgeGrossWages: bridgeGrossWages(input),
    bridgeNetWages: bridgeNetWages(input),
    bridgeHealthcareCost: bridgeHealthcareCost(input),
    bridgeEffectiveAnnualValue: bridgeEffectiveAnnualValue(input),
    acaFamilyTotal: acaFamilyTotal(input),
    alexPreMedicareCost: alexPreMedicareCost(input),
    combinedMedicareCost: combinedMedicareCost(input),
  };
}
