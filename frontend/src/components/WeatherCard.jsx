import {
  formatHumidity,
  formatPrecipitationMm,
  formatTemperatureC,
  formatTimestampReadable,
  formatVisibility,
  formatWindSpeed,
  getWeatherFreshnessMeta,
} from "../utils/safety";
import { RefreshIcon, SunCloudIcon } from "./Icons";
import { StatusPill, SurfaceCard } from "./ui/Primitives";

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
    <SurfaceCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <SunCloudIcon className="h-5 w-5 text-[#124C46]" />
            <h2 className="text-base font-bold text-[#172B2A]">Local Weather</h2>
            {isSimulation && <StatusPill tone="warning">Simulated</StatusPill>}
            {weather && (
              <StatusPill tone={weather.stale ? "warning" : "primary"}>
                {freshness.label}
              </StatusPill>
            )}
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            {locationModeLabel || "Select a location to check local weather"}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={!hasCoordinates || loading || cooldownRemainingSec > 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8E5] bg-white px-3 py-1.5 text-xs font-semibold text-[#172B2A] hover:bg-[#F7F8F5] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshIcon className="h-3.5 w-3.5 text-[#64748B]" />
          {loading
            ? "Fetching..."
            : cooldownRemainingSec > 0
              ? `Wait ${cooldownRemainingSec}s`
              : "Refresh"}
        </button>
      </div>

      {!hasCoordinates && (
        <div className="mt-4 rounded-xl bg-[#F7F8F5] p-4 text-xs text-[#64748B]">
          Choose your current location or a demo destination above to load live weather conditions.
        </div>
      )}

      {hasCoordinates && loading && !weather && (
        <div className="mt-4 rounded-xl bg-[#E6EEE9]/50 p-4 text-xs font-medium text-[#124C46]">
          Loading weather conditions for your selected location...
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-[#C62838]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading || cooldownRemainingSec > 0}
            className="rounded-lg bg-[#C62838] px-3 py-1 text-xs font-semibold text-white hover:bg-[#A51E2C] disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      )}

      {weather && !weather.available && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-[#172B2A]"
        >
          <p className="font-semibold">Live weather unavailable</p>
          <p className="mt-1 text-[#64748B]">
            {weather.detail || "Weather provider did not return usable current metrics."}
          </p>
        </div>
      )}

      {weather && weather.available && (
        <div className="mt-4 space-y-4">
          {weather.stale && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-[#D97706]">
              Showing cached weather data because a fresh lookup failed:{" "}
              {weather.detail || "Temporary provider outage."}
            </div>
          )}

          <div className="flex flex-wrap items-baseline justify-between gap-4 rounded-xl bg-[#F7F8F5] px-4 py-3.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                Observed Area
              </p>
              <p className="text-base font-bold text-[#172B2A]">
                {weather.location_name || "Observed Area"}
              </p>
              <p className="text-xs capitalize text-[#64748B]">
                {weather.weather_description || weather.weather_main || "Condition unavailable"}
              </p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold text-[#124C46]">
                {formatTemperatureC(weather.temperature_c)}
              </p>
              <p className="text-xs text-[#64748B]">
                Feels like {formatTemperatureC(weather.feels_like_c)}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E2E8E5] p-3">
              <dt className="text-[11px] text-[#64748B]">Humidity</dt>
              <dd className="mt-0.5 text-sm font-semibold text-[#172B2A]">
                {formatHumidity(weather.humidity_pct)}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E2E8E5] p-3">
              <dt className="text-[11px] text-[#64748B]">Wind Speed</dt>
              <dd className="mt-0.5 text-sm font-semibold text-[#172B2A]">
                {formatWindSpeed(weather.wind_speed_ms)}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E2E8E5] p-3">
              <dt className="text-[11px] text-[#64748B]">Visibility</dt>
              <dd className="mt-0.5 text-sm font-semibold text-[#172B2A]">
                {formatVisibility(weather.visibility_m)}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E2E8E5] p-3">
              <dt className="text-[11px] text-[#64748B]">Precipitation (1h)</dt>
              <dd className="mt-0.5 text-sm font-semibold text-[#172B2A]">
                {formatPrecipitationMm(weather.precipitation_1h_mm)}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-[#64748B]">
            Observed: {formatTimestampReadable(weather.observed_at)} · Source:{" "}
            {weather.source || "OpenWeatherMap"}
          </p>
        </div>
      )}
    </SurfaceCard>
  );
}
