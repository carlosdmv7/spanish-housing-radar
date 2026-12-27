/** The files written by scripts/export_site_data.py. Absent = not stated. */

export type Tier = "great_deal" | "good_deal" | "fair" | "overpriced" | "very_overpriced";
export type Op = "sale" | "rent";
export type HomeType = "apartment" | "house" | "other";

export interface Listing {
  id: string;
  /** Map area: a València barrio ("valència/russafa") or a town ("paterna"). */
  area: string;
  url: string;
  town: string;
  district?: string;
  barrio?: string;
  comarca?: string;
  op: Op;
  type: HomeType;
  price: number;
  sqm: number;
  rooms?: number;
  floor?: number;
  exterior?: boolean;
  lift?: boolean;
  garage?: "included" | "optional";
  garage_price?: number;
  condition?: "needs_work" | "renovated";
  encumbrance?: string;
  ppsqm: number;
  /** €/m² of the comparison area, before looking at the home itself. */
  area_ppsqm: number;
  /** €/m² to expect from a home like this one, there. */
  expected_ppsqm: number;
  level: "neighbourhood" | "district" | "city" | "municipality" | "comarca";
  comps: number;
  few_comps?: true;
  adjusted?: true;
  size_effect?: number;
  condition_effect?: number;
  lift_effect?: number;
  garage_effect?: number;
  first_seen?: string;
  last_seen: string;
  previous_price?: number;
}

export interface Town {
  municipality: string;
  comarca?: string;
  lat: number;
  lon: number;
  km_to_valencia: number;
  rail_station?: string;
  rail_minutes?: number;
  rail_per_hour?: number;
  flood_share: number;
  flood_share_severe: number;
  sale_listings: number;
  sale_listings_recent: number;
  flats: number;
  flat_median_ppsqm?: number;
  flat_median_price_eur?: number;
  houses: number;
  house_median_ppsqm?: number;
  house_median_price_eur?: number;
  low_sample_flag: boolean;
  income_year?: number;
  net_income_per_household?: number;
  years_of_household_income?: number;
  appraised_ppsqm?: number;
  appraisal_period?: string;
  asking_over_appraised_pct?: number;
  house_low_sample_flag?: boolean;
  house_years_of_household_income?: number;
  flat_p25_ppsqm?: number;
  flat_p75_ppsqm?: number;
  house_p25_ppsqm?: number;
  house_p75_ppsqm?: number;
  /** What tenants declare paying (SERPAVI), not what adverts ask (ADR-0023). */
  official_rent_year?: number;
  official_rent_flats?: number;
  official_rent_flat_ppsqm?: number;
  official_rent_flat_ppsqm_p25?: number;
  official_rent_flat_ppsqm_p75?: number;
  official_rent_flat_eur?: number;
  official_rent_house_ppsqm?: number;
  official_rent_house_ppsqm_p25?: number;
  official_rent_house_ppsqm_p75?: number;
  population?: number;
  population_year?: number;
  population_change_5y_pct?: number;
  homes_sold_12m?: number;
  homes_sold_period?: string;
  homes_sold_per_1000?: number;
}

export interface District {
  district: string;
  flats?: number;
  flat_median_ppsqm?: number;
  flat_median_price_eur?: number;
  years_of_household_income?: number;
  rent_median_ppsqm?: number;
  rent_median_eur?: number;
  rent_pct_of_household_income?: number;
  official_rent_year?: number;
  official_rent_flat_ppsqm?: number;
  official_rent_flat_ppsqm_p25?: number;
  official_rent_flat_ppsqm_p75?: number;
  official_rent_flat_eur?: number;
  net_income_per_household?: number;
  income_year?: number;
  low_sample_flag: boolean;
}

export interface Effect {
  property_type: HomeType;
  feature: string;
  effect: number;
  listings: number;
  listings_with_feature: number;
  cv_r2: number;
  fitted_on: string;
}

export interface Meta {
  generated_at: string;
  last_seen: string;
  listings: number;
  screened: Record<string, number>;
  market: { latest_period?: string; hpi_yoy_general?: number; hpi_yoy_second_hand?: number };
  effects: Effect[];
  /** The warehouse's own checks in the last weekly run. */
  checks?: { passed: number; total: number; run: string };
}

/** One quarter of the INE's second-hand price index for the region. */
export interface TrendPoint { period: string; index: number }

export interface SiteData {
  listings: Listing[];
  towns: Town[];
  districts: District[];
  trend?: TrendPoint[];
  meta: Meta;
}
