import {
  formatHumidity,
  formatPrecipitationMm,
  formatTemperatureC,
  formatTimestampReadable,
  formatVisibility,
  formatWindSpeed,
  getWeatherFreshnessMeta,
} from "../utils/safety";

export default function WeatherCard({
  weather,
  loading,
  error,
  hasCoordinates,
  locationModeLabel,
  isSimulation = false,
  cooldownRemainingSec = 0,
  onRefresh,
}) {
  const freshness = getWeatherFreshnessMeta(weather);

  return (
    <section
      aria-labelledby="weather-card-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="weather-card-heading" className="text-lg font-semibold text-slate-900">
              Current Weather Conditions
            </h2>
            {isSimulation && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                SIMULATION
              </span>
            )}
            {weather && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${freshness.badgeClass}`}
              >
                {freshness.label}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Source context: {locationModeLabel || "No active coordinates selected"}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!hasCoordinates || loading || cooldownRemainingSec > 0}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? "Fetching weather..."
            : cooldownRemainingSec > 0
              ? `Refresh (${cooldownRemainingSec}s)`
              : "Refresh Weather"}
        </button>
      </div>

      {!hasCoordinates && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          Select a destination preset, enable live browser GPS, or enter coordinates above to fetch
          OpenWeatherMap conditions.
        </div>
      )}

      {hasCoordinates && loading && !weather && (
        <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          Loading weather data for selected coordinates...
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || cooldownRemainingSec > 0}
            className="rounded-md bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      )}

      {weather && !weather.available && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold">Live weather unavailable</p>
          <p className="mt-1 text-xs">
            {weather.detail || "OpenWeatherMap did not return usable current weather metrics."}
          </p>
        </div>
      )}

      {weather && weather.available && (
        <div className="mt-4 space-y-4">
          {weather.stale && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Showing cached stale weather data because a fresh provider lookup failed:{" "}
              {weather.detail || "Temporary provider outage."}
            </div>
          )}

          <div className="flex flex-wrap items-baseline justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Observed Area</p>
              <p className="text-base font-semibold text-slate-900">
                {weather.location_name || "Coordinates Area"}
                {weather.country_code ? `, ${weather.country_code}` : ""}
              </p>
              <p className="text-sm capitalize text-slate-700">
                {weather.weather_condition || "Unknown"}
                {weather.weather_description ? ` — ${weather.weather_description}` : ""}
              </p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold text-slate-900">
                {formatTemperatureC(weather.temperature_c)}
              </p>
              <p className="text-xs text-slate-600">
                Feels like {formatTemperatureC(weather.feels_like_c)}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs text-slate-500">Wind Speed</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatWindSpeed(weather.wind_speed_ms)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs text-slate-500">Visibility</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatVisibility(weather.visibility_m)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs text-slate-500">Humidity</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatHumidity(weather.humidity_pct)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs text-slate-500">Rain (1h)</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatPrecipitationMm(weather.rain_1h_mm)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs text-slate-500">Snow (1h)</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                {formatPrecipitationMm(weather.snow_1h_mm)}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <dt className="text-xs text-slate-500">Observation Time</dt>
              <dd className="mt-0.5 text-xs font-medium text-slate-800">
                {formatTimestampReadable(weather.observed_at)}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-500">
            {weather.attribution || "Weather data by OpenWeather"} &bull; Retrieved{" "}
            {formatTimestampReadable(weather.retrieved_at)}
          </p>
        </div>
      )}
    </section>
  );
}
