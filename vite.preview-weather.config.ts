import { defineConfig, mergeConfig, type Plugin } from 'vite';
import base from './vite.config';

const now = Date.now();
const conds = ['partly', 'partly', 'partly', 'cloudy', 'cloudy', 'rain', 'rain'];
const hourly = Array.from({ length: 24 }, (_, i) => ({
  time: new Date(Math.floor(now / 3600000) * 3600000 + i * 3600000).toISOString(),
  tempC: 28 + ([0, 2, 3, 3, 4, 3, 2][i % 7] ?? 0),
  condition: conds[i % 7],
}));
const day = (n: number) => new Date(now + n * 86400000 + 330 * 60000).toISOString().slice(0, 10);
const daily = [
  ['partly', 32, 24],
  ['partly', 33, 25],
  ['rain', 31, 24],
  ['rain', 30, 23],
  ['partly', 31, 24],
  ['cloudy', 32, 24],
  ['clear', 33, 25],
].map(([condition, highC, lowC], n) => ({ date: day(n), condition, highC, lowC }));
const mock = {
  kind: 'weather',
  updatedAt: new Date(now).toISOString(),
  tempC: 28,
  feelsLikeC: 31,
  humidity: 72,
  windKmh: 11,
  windFromDeg: 225,
  pressureHpa: 1012,
  condition: 'partly',
  rainMm: 0.2,
  highC: 32,
  lowC: 24,
  hourly,
  daily,
};

const mockWeather: Plugin = {
  name: 'mock-weather',
  configureServer(server) {
    server.middlewares.use('/api/public/weather', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(mock));
    });
  },
};

export default defineConfig((env) =>
  mergeConfig(typeof base === 'function' ? base(env) : base, { plugins: [mockWeather] }),
);
