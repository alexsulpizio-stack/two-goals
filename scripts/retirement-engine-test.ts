import assert from "node:assert/strict";

import { bridgeEffectiveAnnualValue, coreAssetsAtRetirement, stopDateLabel, runRetirementEngine } from "../src/lib/retirement-engine";
import { asRetirementEngine } from "../src/lib/retirement-inputs";
import { defaultRetirementEngine, type RetirementEngineInputs } from "../src/lib/types";

// Deliberately synthetic: no household balances, benefits or workbook snapshots.
const fixture: RetirementEngineInputs = {
  isExample: false,
  selectedStrategy: "full", selectedMarketCase: "base", retirementAge: 59,
  alexClaimAge: 67, darleneClaimAge: 67, asOfYear: 2020,
  alexBirthYear: 1970, darleneBirthYear: 1968,
  coreAssets: 1_000_000, annualSaving: 10_000, contractIncomeAfterTax: 0,
  projectIncomeAfterTax: 0, projectIncomeEndYear: null,
  pensionMonthlyBenefit: 0, pensionStartAge: 65,
  livingCostBaseYear: 2020, healthcareCostBaseYear: 2020,
  darleneNetWages: 0, darleneGrossWages: 0, useLifeInsurance: false,
  lifeInsuranceCashValue: 20_000, targetPlanningAge: 90, maximumPlanningAge: 100,
  baseReturnPct: 4, conservativeReturnPct: 2, stressNormalReturnPct: 2,
  stressYear0ReturnPct: -15, stressYear1ReturnPct: -5, stressYear2ReturnPct: 1, stressYear3ReturnPct: 2,
  baseInflationPct: 2, conservativeInflationPct: 3, stressInflationPct: 4,
  baseTaxPct: 20, conservativeTaxPct: 25, stressTaxPct: 30, taxMethod: "flat",
  healthcareExtraGrowthPct: 0, socialSecurityCutPct: 22, socialSecurityCutYear: 2033,
  normalizedSpending: 40_000, currentMedicalInSpending: 0, permanentSpendingAdjustmentPct: 0,
  additionalChildSupport: 0, childSupportThroughAge: 27, childSupportEndYear: null,
  annualMortgagePayment: 10_000, mortgagePayoffYear: 2035,
  stressExtraChildSupport: 8_000, stressChildSupportThroughAge: 30, stressChildSupportEndYear: null,
  oneTimeUnexpectedExpense: 12_000,
  acaFamilyGrossPremium: 7_000, acaFamilySubsidyEstimate: 2_000, acaFamilyOutOfPocket: 1_000,
  alexSingleNetPremium: 3_000, alexSingleOutOfPocket: 1_000,
  darleneMedicareAnnualCost: 2_000, alexMedicareAnnualCost: 2_000,
  darleneMedicareStartYear: 2033, alexMedicareStartYear: 2035, stressHealthcareMultiplier: 1.5,
  alexSocialSecurity: { 62: 800, 67: 1_000, 70: 1_200 },
  darleneSocialSecurity: { 62: 700, 67: 900, 70: 1_100 },
  bridgeHoursPerWeek: 10, bridgeHourlyPay: 20, bridgeWeeksPerYear: 40,
  bridgeTaxPct: 20, bridgeEmployeePlusSpousePremium: 2_000, bridgeOutOfPocket: 500,
  bridgeCommutingCosts: 1_111, bridgeStartingAge: 55, bridgeEndingAge: 60,
};
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const run = (patch: Partial<RetirementEngineInputs> = {}) => runRetirementEngine({ ...fixture, ...patch });
const result = run();
const row = result.selected.projection[0];
assert.equal(defaultRetirementEngine.isExample, true);
assert.equal(asRetirementEngine(undefined).isExample, true);
assert.equal(asRetirementEngine({ coreAssets: 123 }).isExample, true);
assert.equal(asRetirementEngine({}).isExample, true);
assert.equal(asRetirementEngine({ coreAssets: 123 }).coreAssets, 123);
assert.equal(asRetirementEngine({ ...fixture, isExample: undefined }).isExample, false);
assert.equal(asRetirementEngine({ ...defaultRetirementEngine, coreAssets: 123 }).isExample, true);
assert.equal(asRetirementEngine(JSON.parse(JSON.stringify(fixture))).isExample, false);
assert.equal(asRetirementEngine({ ...fixture, alexSocialSecurity: { 67: 777 } as typeof fixture.alexSocialSecurity }).isExample, true);
assert.equal(defaultRetirementEngine.retirementAge, 59);
assert.equal(defaultRetirementEngine.targetPlanningAge, 90);
assert.equal(defaultRetirementEngine.maximumPlanningAge, 100);
assert.equal(result.selected.projection.length, 42);
near(row.livingExpenses, 30_000 * 1.02 ** 9);
near(row.healthcare, 6_000 * 1.02 ** 9);
// Current medical costs inside spending are removed once; healthcare phases are unchanged.
{
  const medical = run({ currentMedicalInSpending: 3_000 }).selected.projection[0];
  near(medical.livingExpenses, (40_000 - 10_000 - 3_000) * 1.02 ** 9);
  near(medical.healthcare, row.healthcare);
  near(run({ currentMedicalInSpending: 3_000, permanentSpendingAdjustmentPct: 10 }).selected.projection[0].livingExpenses, 27_000 * 0.9 * 1.02 ** 9);
  near(run({ currentMedicalInSpending: 99_000 }).selected.projection[0].livingExpenses, 0);
  // Older saved plans without the field keep their figures and are not flagged as example data.
  const saved = { ...fixture } as Partial<RetirementEngineInputs>; delete saved.currentMedicalInSpending;
  const migratedSaved = asRetirementEngine(saved);
  assert.equal(migratedSaved.currentMedicalInSpending, 0); assert.equal(migratedSaved.isExample, false);
}
assert.equal(row.mortgage, 10_000); // Nominal fixed payment, not inflated.
// The payoff year is the last year with payments, counted as a full year.
assert.equal(result.selected.projection.find((r) => r.year === 2035)!.mortgage, 10_000);
assert.equal(result.selected.projection.find((r) => r.year === 2036)!.mortgage, 0);
// Year-end savings earn returns until retirement (future value of an annuity).
near(result.selected.startingAssets, 1_000_000 * 1.04 ** 9 + 10_000 * ((1.04 ** 9 - 1) / 0.04));
// Hand check, compounded one year at a time.
{ let balance = 1_000_000; for (let i = 0; i < 9; i += 1) balance = balance * 1.04 + 10_000; near(result.selected.startingAssets, balance); }
near(coreAssetsAtRetirement({ ...fixture, baseReturnPct: 0 }, 59), 1_000_000 + 10_000 * 9);
// The conservative case accumulates at its own return; sequence stress starts from the base path.
near(run({ selectedMarketCase: "conservative" }).selected.startingAssets, 1_000_000 * 1.02 ** 9 + 10_000 * ((1.02 ** 9 - 1) / 0.02));
near(run({ selectedStrategy: "stress" }).selected.startingAssets, result.selected.startingAssets);
near(run({ selectedMarketCase: "sequence" }).selected.startingAssets, result.selected.startingAssets);
// Social Security rises with the scenario's inflation from the as-of year.
{
  const at67 = (r: ReturnType<typeof run>) => r.selected.projection.find((y) => y.alexAge === 67)!;
  near(at67(result).alexSocialSecurity, 1_000 * 12 * 1.02 ** 17);
  near(at67(run({ selectedMarketCase: "conservative" })).alexSocialSecurity, 1_000 * 12 * 1.03 ** 17);
  const highInflation = result.stressTests.find((t) => t.name === "High inflation")!.summary.projection.find((y) => y.alexAge === 67)!;
  near(highInflation.alexSocialSecurity, 1_000 * 12 * 1.04 ** 17);
}
for (const age of [55, 56, 57, 58, 59, 60]) {
  const r = run({ retirementAge: age });
  for (const scenario of [r.selected, ...r.ageComparison, ...r.strategyComparison, ...r.stressTests.map((t) => t.summary)]) {
    assert.equal(scenario.projection.at(-1)!.alexAge, 100);
    for (const point of scenario.projection) for (const value of Object.values(point)) assert.ok(Number.isFinite(value));
  }
}
for (const targetPlanningAge of [90, 91, 95, 100]) {
  const r = run({ targetPlanningAge }).selected;
  assert.deepEqual(r.projection, result.selected.projection, "Summary horizon must not change annual cash flows");
  assert.equal(r.endingBalanceAtTarget, r.projection.find((y) => y.alexAge === targetPlanningAge)!.totalEnding);
  assert.equal(r.maximumUnfundedGap, Math.max(...r.projection.filter((y) => y.alexAge <= targetPlanningAge).map((y) => y.unfundedGap)));
  assert.equal(r.minimumTotalBalance, Math.min(...r.projection.filter((y) => y.alexAge <= targetPlanningAge).map((y) => y.totalEnding)));
}
assert.equal(result.selected.endingBalanceAt95, result.selected.projection.find((y) => y.alexAge === 95)!.totalEnding);
assert.equal(result.selected.endingBalanceAt100, result.selected.projection.at(-1)!.totalEnding);
assert.equal(run({ targetPlanningAge: 100 }).selected.firstUnfundedAgeAfterTarget, null);
assert.equal(run({ maximumPlanningAge: 90 }).selected.endingBalanceAt95, null);
assert.equal(run({ maximumPlanningAge: 90 }).selected.endingBalanceAt100, null);
assert.equal(run({ maximumPlanningAge: 89 }).selected.status, "NOT TESTED");
assert.equal(run({ selectedStrategy: "age60", retirementAge: 55 }).selected.retirementAge, 60);
assert.ok(result.strategyComparison.some((r) => r.strategy === "age60" && r.retirementAge === 60));
assert.deepEqual(run({ selectedMarketCase: "conservative" }).strategyComparison, result.strategyComparison);

const bridge = run({ selectedStrategy: "bridge" }).selected;
const noWorkCost = run({ selectedStrategy: "bridge", bridgeCommutingCosts: 0 }).selected;
near(bridge.projection[0].livingExpenses - noWorkCost.projection[0].livingExpenses, 1_111);
near(bridge.firstYearGrossWithdrawal - noWorkCost.firstYearGrossWithdrawal, 1_111 / 0.8);
near(bridgeEffectiveAnnualValue(fixture), 6_400 + 6_000 - 2_500 - 1_111);
near(run({ selectedStrategy: "bridge", selectedMarketCase: "sequence" }).selected.projection[0].healthcare, 2_500 * 1.04 ** 9);
assert.equal(bridge.projection[2].earnedIncome, 0);

const project = run({ projectIncomeAfterTax: 5_000 }).selected;
assert.ok(project.projection.every((y) => y.earnedIncome === 5_000));
assert.deepEqual(run({ projectIncomeAfterTax: 5_000, targetPlanningAge: 95 }).selected.projection, project.projection);
const ended = run({ projectIncomeAfterTax: 5_000, projectIncomeEndYear: 2030 }).selected.projection;
assert.equal(ended[1].earnedIncome, 5_000); assert.equal(ended[2].earnedIncome, 0);
// Pension: fixed nominal, fully taxed at the scenario rate, from the start age onward, in every strategy.
{
  const before = result.selected.projection;
  const pension = run({ pensionMonthlyBenefit: 500, pensionStartAge: 65 }).selected.projection;
  assert.ok(before.every((year) => year.pension === 0 && year.pensionTax === 0));
  assert.ok(pension.every((year) => year.pension === (year.alexAge >= 65 ? 6_000 : 0)));
  near(pension.find((year) => year.alexAge === 65)!.pensionTax, 1_200);
  assert.deepEqual(pension.filter((year) => year.alexAge < 65), before.filter((year) => year.alexAge < 65));
  const at = (rows: typeof before, age: number) => rows.find((year) => year.alexAge === age)!;
  // Before tax, the pension replaces the same gross amount of savings withdrawals.
  near(at(before, 65).grossWithdrawal - at(pension, 65).grossWithdrawal, 6_000);
  near(at(before, 65).taxes, at(pension, 65).taxes);
  near(at(pension, 65).magiProxy, at(before, 65).magiProxy);
  near(at(run({ pensionMonthlyBenefit: 500, selectedMarketCase: "conservative" }).selected.projection, 80).pensionTax, 1_500);
  for (const selectedStrategy of ["bridge", "contract", "stress"] as const) {
    assert.equal(at(run({ pensionMonthlyBenefit: 500, selectedStrategy }).selected.projection, 70).pension, 6_000);
  }
  assert.equal(at(run({ pensionMonthlyBenefit: 500, pensionStartAge: 70 }).selected.projection, 69).pension, 0);
  assert.equal(run({ pensionMonthlyBenefit: -500 }).selected.projection.at(-1)!.pension, 0);
  assert.equal(run({ pensionMonthlyBenefit: 500, pensionStartAge: 65.5 }).selected.status, "INVALID INPUT");
  assert.equal(run({ pensionStartAge: 0 }).selected.status, "INVALID INPUT");
  // Saved plans from before this field load unchanged and are not marked as example data.
  const saved: Partial<RetirementEngineInputs> = { ...fixture };
  delete saved.pensionMonthlyBenefit; delete saved.pensionStartAge;
  const loaded = asRetirementEngine(saved);
  assert.equal(loaded.isExample, false);
  assert.equal(loaded.pensionMonthlyBenefit, 0);
  assert.equal(loaded.pensionStartAge, 65);
}
// Federal brackets, checked against hand calculations.
{
  // A plan already in 2027 with no inflation isolates the tax arithmetic.
  const now = { asOfYear: 2027, alexBirthYear: 1968, darleneBirthYear: 1968, livingCostBaseYear: 2027, healthcareCostBaseYear: 2027, baseInflationPct: 0, annualMortgagePayment: 0,
    acaFamilyGrossPremium: 0, acaFamilySubsidyEstimate: 0, acaFamilyOutOfPocket: 0, alexSingleNetPremium: 0, alexSingleOutOfPocket: 0, darleneMedicareAnnualCost: 0, alexMedicareAnnualCost: 0, taxMethod: "brackets" as const };
  const year = (patch: Partial<RetirementEngineInputs>, age = 59) => run({ ...now, ...patch }).selected.projection.find((y) => y.alexAge === age)!;
  // $133,200 withdrawn: $100,000 taxable = 2,560 + 74,400 x 12% = 11,488.
  const first = year({ normalizedSpending: 133_200 - 11_488 });
  near(first.grossWithdrawal, 133_200); near(first.taxes, 11_488);
  // Spending below the standard deduction is untaxed.
  near(year({ normalizedSpending: 33_200 }).taxes, 0);
  // $251,450 withdrawn: $218,250 taxable = 2,560 + 9,414 + 25,124 = 37,098.
  near(year({ normalizedSpending: 251_450 - 37_098 }).taxes, 37_098);
  // At 70, both are over 65 (deduction 36,600). Benefits 22,800 x 85% = 19,380 and pension 24,000 come first.
  const later = year({ normalizedSpending: 90_000, pensionMonthlyBenefit: 2_000 }, 70);
  near(later.socialSecurityTax + later.pensionTax, (19_380 + 24_000 - 36_600) * 0.10);
  near(later.grossWithdrawal - later.taxes + 22_800 + 24_000, 90_000);
  // Bridge wages use up the low brackets, so the withdrawal is taxed at higher rates.
  const wages = { selectedStrategy: "bridge" as const, bridgeHoursPerWeek: 40, bridgeHourlyPay: 50, bridgeWeeksPerYear: 50, bridgeCommutingCosts: 0, bridgeEmployeePlusSpousePremium: 0, bridgeOutOfPocket: 0, normalizedSpending: 90_000 };
  const working = year(wages);
  near(working.taxes, working.grossWithdrawal * 0.12); near(working.grossWithdrawal, 10_000 / 0.88);
  // Conservative taxes keep the saved 25/20 proportion.
  near(run({ ...now, conservativeInflationPct: 0, selectedMarketCase: "conservative", normalizedSpending: 133_200 - 11_488 * 1.25 }).selected.projection[0].taxes, 11_488 * 1.25);
  // Partly funded years tax only what is actually withdrawn.
  const poor = year({ normalizedSpending: 133_200 - 11_488, coreAssets: 33_200, annualSaving: 0 });
  near(poor.unfundedGap, 133_200 - 11_488 - 33_200);
  // Brackets are indexed: doubling every price doubles the tax.
  const indexed = run({ ...now, alexBirthYear: 1969, baseInflationPct: 100, normalizedSpending: 133_200 - 11_488 }).selected.projection[0];
  near(indexed.taxes, 11_488 * 2);
}
// Healthcare can grow faster than general inflation; living costs do not change.
{
  const faster = run({ healthcareExtraGrowthPct: 2.5 }).selected.projection[0];
  near(faster.healthcare, 6_000 * 1.045 ** 9); near(faster.livingExpenses, row.livingExpenses);
  near(run({ healthcareExtraGrowthPct: 2.5, selectedMarketCase: "conservative" }).selected.projection[0].healthcare, 6_000 * 1.055 ** 9);
}
// The Social Security cut is a separate stress test and never changes the main result.
{
  const cut = run({ socialSecurityCutPct: 50, socialSecurityCutYear: 2038 });
  assert.deepEqual(cut.selected, result.selected);
  const rows = cut.stressTests.find((t) => t.name === "Social Security cut")!.summary.projection;
  const plain = result.selected.projection;
  assert.equal(rows.find((y) => y.year === 2037)!.alexSocialSecurity, plain.find((y) => y.year === 2037)!.alexSocialSecurity);
  near(rows.find((y) => y.year === 2038)!.alexSocialSecurity, plain.find((y) => y.year === 2038)!.alexSocialSecurity / 2);
  near(rows.find((y) => y.year === 2038)!.darleneSocialSecurity, plain.find((y) => y.year === 2038)!.darleneSocialSecurity / 2);
  assert.equal(run({ socialSecurityCutPct: 101 }).selected.status, "INVALID INPUT");
}
// A bridge job that outlasts Darlene's Medicare start still pays her Medicare cost.
{
  const long = run({ selectedStrategy: "bridge", bridgeEndingAge: 64 }).selected.projection;
  near(long.find((y) => y.year === 2032)!.healthcare, 2_500 * 1.02 ** 12);
  near(long.find((y) => y.year === 2033)!.healthcare, 4_500 * 1.02 ** 13);
}
// Yearly gap: spending exactly the affordable budget lasts; a dollar more does not.
for (const taxMethod of ["flat", "brackets"] as const) for (const coreAssets of [300_000, 1_000_000, 10_000_000]) {
  const s = run({ taxMethod, coreAssets }).selected;
  near(s.plannedLivingBudget, 30_000); near(s.yearlyGap!, s.plannedLivingBudget - s.affordableLivingBudget!);
  assert.equal(s.yearlyGap! > 1, s.status === "RED");
  const at = (budget: number) => run({ taxMethod, coreAssets, normalizedSpending: budget + 10_000 }).selected.maximumUnfundedGap;
  assert.ok(at(s.affordableLivingBudget! - 0.02) <= 1); assert.ok(at(s.affordableLivingBudget! + 1) > 1);
}
assert.equal(run({ additionalChildSupport: 100 }).selected.yearlyGap, null);
// Older saved plans keep the flat tax and general inflation until changed.
{
  const saved: Partial<RetirementEngineInputs> = { ...fixture };
  delete saved.taxMethod; delete saved.healthcareExtraGrowthPct; delete saved.socialSecurityCutPct; delete saved.socialSecurityCutYear;
  const loaded = asRetirementEngine(saved);
  assert.equal(loaded.isExample, false); assert.deepEqual(loaded, fixture);
}
const contract = run({ selectedStrategy: "contract", contractIncomeAfterTax: 9_000 }).selected.projection;
// Contract and bridge pay are in as-of-year dollars and rise from the as-of year (2020), not from retirement.
near(contract[0].earnedIncome, 9_000 * 1.02 ** 9); near(contract[1].earnedIncome, 9_000 * 1.02 ** 10);
near(bridge.projection[0].earnedIncome, 6_400 * 1.02 ** 9); near(bridge.projection[1].earnedIncome, 6_400 * 1.02 ** 10);
const surplus = run({ projectIncomeAfterTax: 1_000_000 }).selected.projection[0];
assert.ok(surplus.surplusNotReinvested > 0); assert.equal(surplus.grossWithdrawal, 0);
near(surplus.coreEnding, surplus.preWithdrawalCore * 1.04); // No withdrawal: the whole balance earns the year's return.

// Conservative timing: the withdrawal leaves at the start of the year and earns no return.
{
  const y = result.selected.projection[0];
  near(y.preWithdrawalCore, y.coreOpening);
  near(y.coreReturn, (y.coreOpening - y.grossWithdrawal) * 0.04);
  near(y.coreEnding, (y.coreOpening - y.grossWithdrawal) * 1.04);
  // Sequence losses also apply only to what remains after the withdrawal.
  const seq = run({ selectedMarketCase: "sequence" }).selected.projection[0];
  near(seq.coreEnding, (seq.coreOpening - seq.grossWithdrawal) * 0.85);
}
// Conservative Social Security tax: 85% of benefits taxed at the scenario rate, paid from the cash need.
{
  const at67 = result.selected.projection.find((y) => y.alexAge === 67)!;
  const benefits = at67.alexSocialSecurity + at67.darleneSocialSecurity;
  near(at67.socialSecurityTax, benefits * 0.85 * 0.2);
  near(at67.netCashNeed, Math.max(0, at67.livingExpenses + at67.mortgage + at67.healthcare + at67.socialSecurityTax - benefits - at67.earnedIncome));
  near(at67.taxes, at67.grossWithdrawal * 0.2 + at67.socialSecurityTax);
  assert.equal(result.selected.projection[0].socialSecurityTax, 0); // No benefits before the claim age.
  near(run({ selectedMarketCase: "conservative" }).selected.projection.find((y) => y.alexAge === 67)!.socialSecurityTax,
    (1_000 + 900) * 12 * 1.03 ** 17 * 0.85 * 0.25);
}

assert.equal(run({ additionalChildSupport: 100 }).selected.status, "NOT TESTED");
assert.equal(run({ selectedStrategy: "stress" }).selected.status, "NOT TESTED");
const stressPatch = { selectedStrategy: "stress" as const, stressChildSupportEndYear: 2030 };
const stress = run(stressPatch);
assert.notEqual(stress.selected.status, "NOT TESTED");
assert.deepEqual(stress.selected.projection, stress.strategyComparison.find((r) => r.strategy === "stress")!.projection);
assert.deepEqual(stress.selected.projection, stress.stressTests.find((r) => r.name === "Combined D stress")!.summary.projection);
assert.deepEqual(run({ ...stressPatch, additionalChildSupport: 3_333, childSupportEndYear: null }).selected, stress.selected);
const support = run({ additionalChildSupport: 1_000, childSupportEndYear: 2030 }).selected;
near(support.projection[1].livingExpenses - result.selected.projection[1].livingExpenses, 1_000 * 1.02 ** 10);
near(support.projection[2].livingExpenses, result.selected.projection[2].livingExpenses);
const inflation = result.stressTests.find((t) => t.name === "High inflation")!.summary.projection[0];
near(inflation.taxes / inflation.grossWithdrawal, 0.2); // Inflation test does not silently raise taxes.
const rich = run({ coreAssets: 10_000_000 });
assert.equal(rich.healthcareTolerance, 12_000);
assert.equal(rich.selected.status, "GREEN");
const unfunded = run({ coreAssets: 0, annualSaving: 0 });
assert.equal(unfunded.selected.status, "RED");
assert.equal(unfunded.selected.firstUnfundedAge, 59);
assert.equal(unfunded.selected.firstUnfundedAgeAfterTarget, 91);
assert.equal(unfunded.selected.firstUnfundedYearAfterTarget, 2061);
assert.equal(unfunded.healthcareTolerance, null);
const proxy = run({ darleneNetWages: 10_000, darleneGrossWages: 12_000 }).selected.projection[0];
near(proxy.magiProxy, Math.min(proxy.preWithdrawalCore, proxy.grossWithdrawal) + proxy.alexSocialSecurity + proxy.darleneSocialSecurity + 12_000);

const legacy = { ...fixture, retirementAge: 57, targetPlanningAge: 95, coreAssets: 654_321, alexSocialSecurity: { 62: 555, 67: 777, 70: 999 } };
const migrated = asRetirementEngine(legacy);
assert.deepEqual(migrated, legacy, "Normalization must preserve every saved value");
const old = { ...legacy } as Partial<RetirementEngineInputs>;
delete old.projectIncomeEndYear; delete old.childSupportEndYear; delete old.stressChildSupportEndYear;
const added = asRetirementEngine(old);
assert.equal(added.childSupportThroughAge, 27); assert.equal(added.childSupportEndYear, null);
assert.equal(added.stressChildSupportThroughAge, 30); assert.equal(added.stressChildSupportEndYear, null);
const laterLegacy = { ...old, asOfYear: 2028 };
delete laterLegacy.livingCostBaseYear; delete laterLegacy.healthcareCostBaseYear;
const laterMigrated = asRetirementEngine(laterLegacy);
assert.equal(laterMigrated.livingCostBaseYear, 2028);
assert.equal(laterMigrated.healthcareCostBaseYear, 2028);
assert.equal(laterMigrated.coreAssets, old.coreAssets);
assert.equal(laterMigrated.normalizedSpending, old.normalizedSpending);
assert.equal(asRetirementEngine({ ...laterLegacy, livingCostBaseYear: 2022 }).livingCostBaseYear, 2022);
assert.equal(added.coreAssets, old.coreAssets); assert.equal(added.retirementAge, 57); assert.equal(added.targetPlanningAge, 95);
assert.equal(run({ alexClaimAge: 63 as 67 }).selected.status, "INVALID INPUT");
assert.equal(asRetirementEngine({ ...fixture, alexClaimAge: 63 as 67 }).alexClaimAge, 63);
assert.equal(run({ darleneMedicareStartYear: 2050 }).selected.status, "INVALID INPUT");
assert.equal(run({ maximumPlanningAge: 101 }).selected.status, "INVALID INPUT");
assert.equal(run({ retirementAge: NaN }).selected.status, "INVALID INPUT");
assert.equal(run({ baseTaxPct: 100 }).selected.status, "INVALID INPUT");
// Stop-date labels must match the model: the last pay year is the year before the first retirement year.
for (const age of [55, 59, 60]) {
  const { selected } = run({ retirementAge: age });
  assert.equal(stopDateLabel(age, fixture.alexBirthYear), `End of ${selected.retirementYear - 1} (age ${age - 1})`);
  assert.equal(selected.projection[0].year, selected.retirementYear);
}
console.log("retirement engine: synthetic formula, horizon, strategy, income, support, and saved-input regressions passed");
