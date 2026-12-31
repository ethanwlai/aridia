import ExternalLink from './ExternalLink';
import logo from '../assets/openweather-logo.png';

export default function WeatherAttribution() {
  return (
    <ExternalLink className="weather-attribution" href="https://openweathermap.org/">
      <img src={logo} alt="OpenWeather" height="14" />
      <span>Weather data provided by OpenWeather</span>
    </ExternalLink>
  );
}
