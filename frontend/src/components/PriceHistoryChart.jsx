import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { formatCurrency, formatDateTime } from '../utils/formatters';

export default function PriceHistoryChart({
  history = [],
  targetPrice,
  currency = 'INR',
  height = 280,
}) {
  if (!history || history.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-500 dark:border-navy-700 dark:text-slate-400">
        No price observations recorded yet. Checks run automatically on schedule.
      </div>
    );
  }

  const data = history.map((item) => ({
    time: formatDateTime(item.recorded_at),
    price: Number(item.observed_price),
  }));

  const prices = data.map((d) => d.price);
  const minPrice = Math.min(...prices, targetPrice || Infinity);
  const maxPrice = Math.max(...prices, targetPrice || 0);

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2563eb" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
          <XAxis
            dataKey="time"
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[Math.max(0, Math.floor(minPrice * 0.9)), Math.ceil(maxPrice * 1.08)]}
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => `${currency === 'INR' ? '₹' : ''}${val}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f1f40',
              borderColor: '#1f3f7a',
              borderRadius: '12px',
              color: '#f8fafc',
              fontSize: '12px',
            }}
            formatter={(value) => [formatCurrency(value, currency), 'Observed Price']}
          />
          {targetPrice && (
            <ReferenceLine
              y={Number(targetPrice)}
              stroke="#10b981"
              strokeDasharray="5 5"
              label={{
                value: `Target ${formatCurrency(targetPrice, currency)}`,
                position: 'insideTopRight',
                fill: '#10b981',
                fontSize: 11,
                fontWeight: 600,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="price"
            stroke="#2563eb"
            strokeWidth={2.5}
            fill="url(#priceGradient)"
            activeDot={{ r: 5, fill: '#2563eb', stroke: '#fff', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
