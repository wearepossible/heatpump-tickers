/*
 * figures.js
 *
 * Every number the page uses lives in this file, so updating the site after
 * a new DESNZ release means editing one place.
 *
 * - INPUTS are the raw figures, each with its source and any caveat.
 *   These are the only values that should ever be edited by hand.
 * - DERIVED values are calculated from the inputs below. Don't edit them;
 *   change the input instead.
 *
 * This is plain JavaScript (not JSON) so the page works when opened straight
 * from disk, without a local server.
 *
 * The result is a single frozen global object, FIGURES, read by ticker.js.
 */

(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Inputs                                                             */
  /* ------------------------------------------------------------------ */

  const inputs = {
    // Retrofit heat pumps installed in 2025.
    // Source: DESNZ heat pump deployment statistics, via
    // https://www.renewableenergymagazine.com/miscellaneous/uk-heat-pump-deployment-statistics-for-2025-20260312
    // Caveat: certified retrofit installs only; excludes new builds and
    // uncertified installs. Status: checked.
    installsPerYear: 51886,

    // Growth in installs in 2025, compared with 2024 (7%).
    // Source: as above. Caveat: the "time remaining" figure assumes this
    // rate continues. Status: checked.
    annualGrowth: 0.07,

    // Government target: heat pumps a year by 2030.
    // Source: Warm Homes Plan,
    // https://www.gov.uk/government/publications/warm-homes-plan/warm-homes-plan-html
    // Status: checked.
    targetPerYear: 450000,
    targetYear: 2030,

    // The year the installs figure above refers to. Used as the starting
    // point for the "time remaining" sum.
    baseYear: 2025,

    // Warm Homes Plan public investment, in pounds.
    // Source: Warm Homes Plan (link above). Caveat: includes loans and
    // finance, not just grants. Status: checked.
    warmHomesPlanFunding: 15e9,

    // Cut to the Warm Homes Plan in the Budget of 28 October 2026, in pounds.
    // Source: https://www.carbonbrief.org/uk-budget-2026-key-climate-and-energy-announcements
    // Status: checked.
    warmHomesPlanCut: 1e9,

    // Boiler Upgrade Scheme budget, in pounds.
    // Source: https://selectra.co.uk/energy/news/boiler-upgrade-scheme-budget-cut-2027-28
    // Caveat: rises broadly with inflation after 2027–28. Status: checked.
    busBudget2027: 400e6, // now planned for 2027–28
    busBudget2027Previous: 600e6, // previously planned for 2027–28
    busBudget2029Previous: 709e6, // previously due by 2029–30

    // Share of hours in which gas set the power price in Great Britain, 2021.
    // Source: Zakeri et al. (2023), https://pure.iiasa.ac.at/19109
    // Caveat: 2021 data; figure taken from Carbon Brief's chart, not yet
    // checked in the paper's tables. Status: partly checked.
    gasSetsPriceShare: 0.98,

    // Number of UK households.
    // Source: ONS: https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/families/bulletins/familiesandhouseholds/2025
    ukHouseholds: 29e6,

    // Nordic heat pump ownership, as a fraction of households
    // ("two in five", from the script).
    // Source: none yet; may understate it. Start with the European Heat
    // Pump Association. Status: TO CHECK before launch.
    nordicOwnershipShare: 2 / 5,
  };

  /* ------------------------------------------------------------------ */
  /* Derived values                                                     */
  /* ------------------------------------------------------------------ */

  // 365 days × 86,400 seconds = 31,536,000.
  const secondsPerYear = 365 * 86400;

  // How many seconds pass between heat pumps at each pace.
  // Target: about 70.1 s. Actual: about 607.8 s (10 minutes 8 seconds).
  const targetIntervalSeconds = secondsPerYear / inputs.targetPerYear;
  const actualIntervalSeconds = secondsPerYear / inputs.installsPerYear;

  // How many times today's rate the target is (about 8.67).
  const targetMultiple = inputs.targetPerYear / inputs.installsPerYear;

  // Today's rate as a whole-number percentage of the target (11.5% → 12).
  const sharePercent = Math.round(
    (inputs.installsPerYear / inputs.targetPerYear) * 100
  );

  // Years to reach the target pace if installs keep growing at annualGrowth.
  // Solves installs × (1 + growth)^years = target for years (31.9 → 32).
  const yearsRemaining = Math.round(
    Math.log(targetMultiple) / Math.log(1 + inputs.annualGrowth)
  );

  // Full target-pace heat pumps that would be done in the time it takes to
  // install one at the actual pace (8.67 → 8). Rounded down on purpose:
  // only completed heat pumps count.
  const targetPerActualInterval = Math.floor(
    actualIntervalSeconds / targetIntervalSeconds
  );

  // The target expressed as "one home in N" each year (28m → about 62).
  const homesPerTargetInstall = Math.round(
    inputs.ukHouseholds / inputs.targetPerYear
  );

  /* ------------------------------------------------------------------ */
  /* Export                                                             */
  /* ------------------------------------------------------------------ */

  window.FIGURES = Object.freeze({
    ...inputs,
    secondsPerYear,
    targetIntervalSeconds,
    actualIntervalSeconds,
    targetMultiple,
    sharePercent,
    yearsRemaining,
    targetReachedYear: inputs.baseYear + yearsRemaining,
    targetPerActualInterval,
    homesPerTargetInstall,
  });
})();
