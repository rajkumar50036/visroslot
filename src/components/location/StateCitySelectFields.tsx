"use client";

import React, { useState } from "react";
import {
  getCitiesForState,
  INDIAN_STATE_NAMES,
  matchKnownStateName,
} from "@/lib/location/indiaStatesCities";

interface StateCitySelectFieldsProps {
  stateValue: string;
  cityValue: string;
  onStateChange: (nextState: string) => void;
  onCityChange: (nextCity: string) => void;
  required?: boolean;
  labelClassName?: string;
  inputClassName?: string;
  stateLabel?: string;
  cityLabel?: string;
}

const CUSTOM_CITY_OPTION = "__OTHER__";

export function StateCitySelectFields({
  stateValue,
  cityValue,
  onStateChange,
  onCityChange,
  required = false,
  labelClassName = "block text-xs font-semibold text-[#161B18] dark:text-[#F2F4F2] mb-1.5",
  inputClassName = "w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] dark:bg-[#0E1513] border border-[#E6EBE5] dark:border-[#22322D] rounded-lg focus:outline-none focus:border-[#123C30]",
  stateLabel = "State",
  cityLabel = "City",
}: StateCitySelectFieldsProps) {
  const matchedState = matchKnownStateName(stateValue);
  const stateOptions =
    matchedState && !INDIAN_STATE_NAMES.includes(matchedState)
      ? [matchedState, ...INDIAN_STATE_NAMES]
      : INDIAN_STATE_NAMES;

  const citiesForState = getCitiesForState(matchedState || stateValue);
  const cityMatchesPreset = citiesForState.some(
    (c) => c.toLowerCase() === String(cityValue || "").trim().toLowerCase()
  );

  const [manualCityMode, setManualCityMode] = useState(false);
  const showCustomCityInput =
    citiesForState.length === 0 ||
    manualCityMode ||
    (Boolean(cityValue.trim()) && !cityMatchesPreset);

  const selectedCityOption =
    !cityValue.trim()
      ? manualCityMode
        ? CUSTOM_CITY_OPTION
        : ""
      : cityMatchesPreset
      ? citiesForState.find((c) => c.toLowerCase() === cityValue.trim().toLowerCase()) || cityValue
      : CUSTOM_CITY_OPTION;

  return (
    <>
      <div>
        <label className={labelClassName}>{stateLabel}</label>
        <select
          required={required}
          value={matchedState}
          onChange={(e) => {
            const nextState = e.target.value;
            onStateChange(nextState);
            const nextCities = getCitiesForState(nextState);
            if (
              cityValue &&
              !nextCities.some((c) => c.toLowerCase() === cityValue.trim().toLowerCase())
            ) {
              setManualCityMode(false);
              onCityChange("");
            }
          }}
          className={inputClassName}
        >
          <option value="">Select State</option>
          {stateOptions.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className={labelClassName}>{cityLabel}</label>
        {citiesForState.length > 0 ? (
          <div className="space-y-2">
            <select
              required={required && !showCustomCityInput}
              value={selectedCityOption}
              onChange={(e) => {
                const val = e.target.value;
                if (val === CUSTOM_CITY_OPTION) {
                  setManualCityMode(true);
                  if (cityMatchesPreset) onCityChange("");
                } else {
                  setManualCityMode(false);
                  onCityChange(val);
                }
              }}
              className={inputClassName}
            >
              <option value="">Select City</option>
              {citiesForState.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value={CUSTOM_CITY_OPTION}>Other (enter city manually)</option>
            </select>

            {showCustomCityInput && (
              <input
                type="text"
                required={required}
                placeholder="Enter your city / town"
                value={cityValue}
                onChange={(e) => onCityChange(e.target.value)}
                className={inputClassName}
              />
            )}
          </div>
        ) : (
          <input
            type="text"
            required={required}
            placeholder={matchedState ? "Enter your city" : "Select State first, or enter city"}
            value={cityValue}
            onChange={(e) => onCityChange(e.target.value)}
            className={inputClassName}
          />
        )}
      </div>
    </>
  );
}
