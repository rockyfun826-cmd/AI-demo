// Custom Crosshair & Labels Plugin
const crosshairPlugin = {
  id: 'crosshair',
  afterDraw: (chart) => {
    if (chart.crosshair && chart.crosshair.x && chart.crosshair.y) {
      const { ctx, chartArea: { left, right, top, bottom }, scales: { x, y } } = chart;
      const { x: mouseX, y: mouseY } = chart.crosshair;

      if (mouseX < left || mouseX > right || mouseY < top || mouseY > bottom) return;

      ctx.save();

      // Draw lines
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#555';

      // Horizontal line
      ctx.beginPath();
      ctx.moveTo(left, mouseY);
      ctx.lineTo(right, mouseY);
      ctx.stroke();

      // Vertical line
      ctx.beginPath();
      ctx.moveTo(mouseX, top);
      ctx.lineTo(mouseX, bottom);
      ctx.stroke();

      // Draw Price Label (Right Axis)
      const price = y.getValueForPixel(mouseY).toFixed(2);
      ctx.setLineDash([]);
      ctx.fillStyle = '#2962ff';
      const priceLabelWidth = ctx.measureText(price).width + 10;
      ctx.fillRect(right, mouseY - 10, priceLabelWidth, 20);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(price, right + 5, mouseY);

      // Draw Date Label (Bottom Axis)
      const date = luxon.DateTime.fromMillis(x.getValueForPixel(mouseX)).toLocaleString(luxon.DateTime.DATE_MED);
      const dateLabelWidth = ctx.measureText(date).width + 10;
      ctx.fillStyle = '#363c4e';
      ctx.fillRect(mouseX - dateLabelWidth / 2, bottom, dateLabelWidth, 20);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(date, mouseX, bottom + 10);

      ctx.restore();
    }
  }
};

// Fibonacci Retracement Plugin
const fibonacciPlugin = {
  id: 'fibonacciRetracement',
  afterDatasetsDraw: (chart, args, options) => {
    if (options.levels && options.levels.length > 0) {
      const { ctx, chartArea: { left, right, top, bottom }, scales: { y } } = chart;
      const levels = options.levels;

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();

      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = 'bold 11px Inter';

      levels.forEach(level => {
        const yPos = y.getPixelForValue(level.price);
        if (yPos >= top && yPos <= bottom) {
          ctx.strokeStyle = level.color || 'rgba(255, 255, 255, 0.4)';
          ctx.beginPath();
          ctx.moveTo(left, yPos);
          ctx.lineTo(right, yPos);
          ctx.stroke();

          const label = `${level.label} (${level.price.toFixed(2)})`;
          const textWidth = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(19, 23, 34, 0.7)';
          ctx.fillRect(left + 5, yPos - 15, textWidth + 10, 14);
          ctx.fillStyle = level.color || '#fff';
          ctx.fillText(label, left + 10, yPos - 2);
        }
      });
      ctx.restore();
    }
  }
};

// Support and Resistance Plugin
const supportResistancePlugin = {
  id: 'supportResistance',
  afterDatasetsDraw: (chart, args, options) => {
    if (options.levels && options.levels.length > 0) {
      const { ctx, chartArea: { left, right, top, bottom }, scales: { y } } = chart;
      const levels = options.levels;

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, bottom - top);
      ctx.clip();

      ctx.lineWidth = 1;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '10px Inter';

      levels.forEach(level => {
        const yPos = y.getPixelForValue(level.price);
        if (yPos >= top && yPos <= bottom) {
          ctx.strokeStyle = level.color;
          ctx.setLineDash(level.type === 'Resistance' ? [3, 3] : []);
          ctx.beginPath();
          ctx.moveTo(left, yPos);
          ctx.lineTo(right, yPos);
          ctx.stroke();

          const label = `${level.type}: ${level.price.toFixed(2)}`;
          const textWidth = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(19, 23, 34, 0.8)';
          ctx.fillRect(left + 5, yPos - 13, textWidth + 10, 12);
          ctx.fillStyle = level.color;
          ctx.fillText(label, left + 10, yPos - 2);
        }
      });
      ctx.restore();
    }
  }
};

async function updateData() {
  try {
    const response = await fetch('/api/system-data');
    const data = await response.json();

    document.getElementById('cpu').innerText = `${data.cpu.toFixed(1)}%`;
    const memUsedPercent = (data.mem.used / data.mem.total * 100).toFixed(1);
    document.getElementById('mem').innerText = `${memUsedPercent}%`;

    const tbody = document.querySelector('#processes tbody');
    tbody.innerHTML = '';
    data.processes.forEach(proc => {
      const row = document.createElement('tr');
      const cpuClass = proc.cpu > 50 ? 'high-usage' : '';
      row.innerHTML = `
        <td>${proc.pid}</td>
        <td>${proc.name}</td>
        <td class="${cpuClass}">${proc.cpu.toFixed(1)}</td>
        <td>${proc.mem.toFixed(1)}</td>
      `;
      tbody.appendChild(row);
    });
  } catch (error) {
    console.error('Error fetching data:', error);
  }
}

function calculateEMA(data, period) {
  if (data.length < period) return new Array(data.length).fill(null);
  const multiplier = 2 / (period + 1);
  let ema = [data[0]];
  for (let i = 1; i < data.length; i++) {
    ema.push((data[i] * multiplier) + (ema[i - 1] * (1 - multiplier)));
  }
  return ema;
}


let priceChart; // Candlestick + EMA
let rsiChartInstance;
let callOiChartInstance;
let putOiChartInstance;
let callVolChartInstance;
let putVolChartInstance;
let currentSymbol = 'AVGO';
let lastFinancialData = null;
let currentISType = 'annual'; // 'annual' or 'quarterly'
let allNews = []; // Global news store
let currentNewsFilter = 'all';
let currentInterval = '1d'; // '1d' or '1wk'

function setISType(type) {
  currentISType = type;
  document.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.innerText.toLowerCase() === type);
  });
  if (lastFinancialData) {
    renderIncomeStatementTable(lastFinancialData);
  }
}

function autoScaleY(chart) {
  const xAxis = chart.scales.x;
  let min = Infinity;
  let max = -Infinity;

  chart.data.datasets.forEach(dataset => {
    if (dataset.yAxisID === 'yVolume' || dataset.yAxisID === 'yRSI') return; // Skip indicator axes

    dataset.data.forEach(d => {
      if (d.x >= xAxis.min && d.x <= xAxis.max) {
        if (d.o !== undefined) { // Candlestick
          if (d.l < min) min = d.l;
          if (d.h > max) max = d.h;
        } else if (d.y !== undefined) { // Line / EMA
          if (d.y < min) min = d.y;
          if (d.y > max) max = d.y;
        }
      }
    });
  });

  if (min !== Infinity && max !== -Infinity) {
    const range = max - min;
    const padding = range * 0.1; // 10% padding
    chart.options.scales.y.min = Math.max(0.1, min - padding);
    chart.options.scales.y.max = max + padding;
    chart.update('none');
  }
}

function syncXScales(source, target) {
  if (!target) return;
  const xAxis = source.scales.x;
  target.options.scales.x.min = xAxis.min;
  target.options.scales.x.max = xAxis.max;
  target.update('none');
}

function handleZoomPan(source, target, data) {
  if (!target || !data || data.length === 0) return;

  const xAxis = source.scales.x;
  const dataMax = data[data.length - 1].x;
  const currentRange = xAxis.max - xAxis.min;
  const padding = currentRange * 0.05;

  // Boundary logic: keep latest price in view with padding
  if (xAxis.max < dataMax + padding) {
    source.options.scales.x.max = dataMax + padding;
    source.options.scales.x.min = source.options.scales.x.max - currentRange;
  }

  syncXScales(source, target);
  autoScaleY(source);
}

function updateDataWindow(symbol, d, rsi) {
  const window = document.getElementById('ohlc-window');
  if (!window || !d) return;

  window.querySelector('.symbol-label').innerText = symbol;
  document.getElementById('win-o').innerText = d.o.toFixed(2);
  document.getElementById('win-h').innerText = d.h.toFixed(2);
  document.getElementById('win-l').innerText = d.l.toFixed(2);
  document.getElementById('win-c').innerText = d.c.toFixed(2);
  document.getElementById('win-v').innerText = formatNumber(d.v || 0);
  document.getElementById('win-rsi').innerText = rsi ? rsi.toFixed(2) : 'n/a';

  // Color close based on open
  const closeEl = document.getElementById('win-c');
  closeEl.style.color = d.c >= d.o ? 'var(--up-color)' : 'var(--down-color)';
}

function calculateRSI(data, period = 14) {
  if (data.length <= period) return new Array(data.length).fill(null);

  let gains = [];
  let losses = [];

  for (let i = 1; i < data.length; i++) {
    const diff = data[i] - data[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }

  let avgGain = gains.slice(0, period).reduce((a, b) => a + b) / period;
  let avgLoss = losses.slice(0, period).reduce((a, b) => a + b) / period;

  let rsi = new Array(period).fill(null);

  const calculateRSIValue = (gain, loss) => {
    if (loss === 0) return 100;
    if (gain === 0) return 0;
    const rs = gain / loss;
    return 100 - (100 / (1 + rs));
  };

  rsi.push(calculateRSIValue(avgGain, avgLoss));

  for (let i = period; i < gains.length; i++) {
    avgGain = (avgGain * (period - 1) + gains[i]) / period;
    avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    rsi.push(calculateRSIValue(avgGain, avgLoss));
  }

  return rsi;
}

function findSupportResistance(data) {
  if (data.length < 20) return [];

  const levels = [];
  const window = 10; // Check 10 candles before and after
  const threshold = 0.015; // 1.5% clustering threshold

  // Find local peaks and troughs
  for (let i = window; i < data.length - window; i++) {
    const currentHigh = data[i].h;
    const currentLow = data[i].l;

    let isPeak = true;
    let isTrough = true;

    for (let j = i - window; j <= i + window; j++) {
      if (i === j) continue;
      if (data[j].h > currentHigh) isPeak = false;
      if (data[j].l < currentLow) isTrough = false;
    }

    if (isPeak) levels.push({ price: currentHigh, type: 'Resistance', count: 1 });
    if (isTrough) levels.push({ price: currentLow, type: 'Support', count: 1 });
  }

  // Cluster levels
  const clustered = [];
  levels.forEach(level => {
    const match = clustered.find(c => Math.abs(c.price - level.price) / c.price < threshold && c.type === level.type);
    if (match) {
      match.price = (match.price * match.count + level.price) / (match.count + 1);
      match.count++;
    } else {
      clustered.push(level);
    }
  });

  // Filter and sort
  const currentPrice = data[data.length - 1].c;
  const resistance = clustered
    .filter(l => l.type === 'Resistance' && l.price > currentPrice)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2)
    .map(l => ({ ...l, color: 'rgba(239, 83, 80, 0.6)' }));

  const support = clustered
    .filter(l => l.type === 'Support' && l.price < currentPrice)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2)
    .map(l => ({ ...l, color: 'rgba(38, 166, 154, 0.6)' }));

  return [...resistance, ...support];
}

async function updateSymbol() {
  const input = document.getElementById('symbolInput');
  const symbol = input.value.toUpperCase();
  if (symbol && symbol !== currentSymbol) {
    currentSymbol = symbol;
    await updateStock();
    await updatePrice();
  }
}

function resetZoom() {
  if (priceChart) priceChart.resetZoom();
  if (rsiChartInstance) rsiChartInstance.resetZoom();
}

async function setTimeframe(interval) {
  currentInterval = interval;
  document.querySelectorAll('.timeframe-btn').forEach(btn => {
    btn.classList.toggle('active', (interval === '1d' && btn.innerText === 'Daily') || (interval === '1wk' && btn.innerText === 'Weekly'));
  });
  await updateStock();
}

async function updateStock() {
  try {
    const symbol = currentSymbol;

    // Fetch quote
    const quoteRes = await fetch(`/api/stock-quote?symbol=${symbol}`);
    const quote = await quoteRes.json();

    const priceDisplay = document.getElementById('current-price');
    const changeClass = quote.dp >= 0 ? 'price-up' : 'price-down';
    priceDisplay.className = `price-display ${changeClass}`;
    priceDisplay.innerHTML = `
      <span class="symbol">${symbol}</span>
      <span class="price">$${quote.c.toFixed(2)}</span>
      <span class="change">${quote.dp > 0 ? '+' : ''}${quote.dp.toFixed(2)}%</span>
    `;

    // Fetch candle
    try {
      const candleRes = await fetch(`/api/stock-candle?symbol=${symbol}&interval=${currentInterval}`);
      const candle = await candleRes.json();
      if (candle.s === 'ok' && candle.t && candle.t.length > 0) {
        const data = candle.t.map((t, i) => ({
          x: t * 1000, // Timestamp in ms
          o: candle.o[i],
          h: candle.h[i],
          l: candle.l[i],
          c: candle.c[i]
        }));

        // Merge real-time quote into candle data
        if (quote && quote.c) {
          const lastCandle = data[data.length - 1];
          const quoteTime = (quote.t || Math.floor(Date.now() / 1000)) * 1000;
          const isSameDay = new Date(lastCandle.x).toDateString() === new Date(quoteTime).toDateString();

          if (isSameDay) {
            lastCandle.c = quote.c;
            lastCandle.h = Math.max(lastCandle.h, quote.h || quote.c);
            lastCandle.l = Math.min(lastCandle.l, quote.l || quote.c);
          } else if (quoteTime > lastCandle.x && currentInterval === '1d') {
            data.push({
              x: quoteTime,
              o: quote.o || quote.c,
              h: quote.h || quote.c,
              l: quote.l || quote.c,
              c: quote.c
            });
          }
        }

        // Dynamic range calculations based on data returned
        const latestTime = data[data.length - 1].x;
        const minTime = data[0].x;
        const rangePadding = (latestTime - minTime) * 0.05; // 5% padding
        const maxTime = latestTime + rangePadding;

        // EMA Calculations
        const closes = data.map(d => d.c);
        const ema10Data = data.map((d, i) => ({ x: d.x, y: calculateEMA(closes, 10)[i] }));
        const ema20Data = data.map((d, i) => ({ x: d.x, y: calculateEMA(closes, 20)[i] }));
        const ema50Data = data.map((d, i) => ({ x: d.x, y: calculateEMA(closes, 50)[i] }));

        // RSI Calculation
        const rsiValues = calculateRSI(closes, 14);
        const rsiData = data.map((d, i) => ({ x: d.x, y: rsiValues[i] }));

        // Volume Data
        const volumeData = candle.t.map((t, i) => ({
          x: t * 1000,
          y: candle.v[i],
          color: candle.c[i] >= candle.o[i] ? 'rgba(38, 166, 154, 0.3)' : 'rgba(239, 83, 80, 0.3)'
        }));

        // Calculate Fibonacci Levels
        const high = Math.max(...candle.h);
        const low = Math.min(...candle.l);
        const diff = high - low;
        const fibRatioLevels = [
          { ratio: 0, label: '0%', color: '#ef5350' },
          { ratio: 0.236, label: '23.6%', color: '#ffa726' },
          { ratio: 0.382, label: '38.2%', color: '#ffee58' },
          { ratio: 0.5, label: '50%', color: '#66bb6a' },
          { ratio: 0.618, label: '61.8%', color: '#26a69a' },
          { ratio: 0.786, label: '78.6%', color: '#42a5f5' },
          { ratio: 1, label: '100%', color: '#ef5350' }
        ];

        const fibonacciLevels = fibRatioLevels.map(f => ({
          price: high - (f.ratio * diff),
          label: f.label,
          color: f.color
        }));

        // Calculate Support and Resistance
        const srLevels = findSupportResistance(data);

        // Update charts
        const pCtx = document.getElementById('stockChart').getContext('2d');
        const rCtx = document.getElementById('rsiChart').getContext('2d');

        if (priceChart) priceChart.destroy();
        if (rsiChartInstance) rsiChartInstance.destroy();

        priceChart = new Chart(pCtx, {
          type: 'candlestick',
          data: {
            datasets: [
              {
                label: `${symbol}`,
                data: data,
                color: {
                  up: '#26a69a',
                  down: '#ef5350',
                  unchanged: '#999',
                },
                borderColor: {
                  up: '#26a69a',
                  down: '#ef5350',
                  unchanged: '#999',
                },
                wickColor: {
                  up: '#26a69a',
                  down: '#ef5350',
                  unchanged: '#999',
                },
                borderWidth: 1,
                barPercentage: 0.9,
                categoryPercentage: 0.9
              },
              {
                label: 'EMA 10',
                type: 'line',
                data: ema10Data,
                borderColor: 'rgba(255, 152, 0, 0.7)',
                borderWidth: 1,
                pointRadius: 0,
                fill: false
              },
              {
                label: 'EMA 20',
                type: 'line',
                data: ema20Data,
                borderColor: 'rgba(156, 39, 176, 0.7)',
                borderWidth: 1,
                pointRadius: 0,
                fill: false
              },
              {
                label: 'EMA 50',
                type: 'line',
                data: ema50Data,
                borderColor: 'rgba(33, 150, 243, 0.7)',
                borderWidth: 1,
                pointRadius: 0,
                fill: false
              },
              {
                label: 'Volume',
                type: 'bar',
                data: volumeData,
                backgroundColor: volumeData.map(d => d.color),
                borderWidth: 0,
                yAxisID: 'yVolume',
                barPercentage: 0.9,
                categoryPercentage: 0.9,
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: {
              padding: 0
            },
            interaction: {
              mode: 'index',
              intersect: false,
            },
            plugins: {
              legend: {
                display: false, // Cleaner look
              },
              tooltip: {
                enabled: true,
                position: 'nearest',
                callbacks: {
                  label: (context) => {
                    const d = context.raw;
                    if (d.o !== undefined) {
                      return [
                        `O: ${d.o.toFixed(2)}`,
                        `H: ${d.h.toFixed(2)}`,
                        `L: ${d.l.toFixed(2)}`,
                        `C: ${d.c.toFixed(2)}`,
                        `V: ${formatNumber(candle.v[context.dataIndex])}`,
                        `RSI: ${rsiValues[context.dataIndex] ? rsiValues[context.dataIndex].toFixed(2) : 'N/A'}`
                      ];
                    }
                    if (context.dataset.label === 'Volume') {
                      return `Volume: ${formatNumber(d.y)}`;
                    }
                    if (context.dataset.label.startsWith('RSI')) {
                      return `RSI: ${d.y.toFixed(2)}`;
                    }
                    return `${context.dataset.label}: ${d.y.toFixed(2)}`;
                  }
                }
              },
              zoom: {
                pan: {
                  enabled: true,
                  mode: 'x',
                  onPan: ({ chart }) => handleZoomPan(chart, rsiChartInstance, data),
                  onPanComplete: ({ chart }) => autoScaleY(chart)
                },
                zoom: {
                  wheel: { enabled: true },
                  pinch: { enabled: true },
                  drag: {
                    enabled: true,
                    backgroundColor: 'rgba(41, 98, 255, 0.1)'
                  },
                  mode: 'x',
                  onZoom: ({ chart }) => handleZoomPan(chart, rsiChartInstance, data),
                  onZoomComplete: ({ chart }) => autoScaleY(chart)
                },
                limits: {
                  x: {
                    min: minTime,
                    max: maxTime,
                    minRange: 1000 * 60 * 60 * 24 * 3 // 3 days min
                  }
                }
              },
              fibonacciRetracement: {
                levels: fibonacciLevels
              },
              supportResistance: {
                levels: srLevels
              }
            },
            scales: {
              x: {
                type: 'time',
                min: minTime,
                max: maxTime,
                offset: true,
                grid: {
                  color: 'rgba(255, 255, 255, 0.05)',
                  borderColor: 'rgba(255, 255, 255, 0.1)',
                  tickColor: 'rgba(255, 255, 255, 0.1)'
                },
                ticks: {
                  display: false
                }
              },
              y: {
                type: 'logarithmic',
                position: 'right',
                grid: {
                  color: 'rgba(255, 255, 255, 0.05)',
                  borderColor: 'rgba(255, 255, 255, 0.1)',
                },
                ticks: {
                  color: '#787b86',
                  font: { size: 11 }
                },
                afterFit: (axis) => { axis.width = 80; }
              },
              yDummy: { // To force left alignment
                position: 'left',
                display: true,
                grid: { display: false },
                ticks: { display: false },
                afterFit: (axis) => { axis.width = 40; }
              },
              yVolume: {
                position: 'right',
                display: false,
                grid: { display: false },
                max: Math.max(...candle.v) * 3, // Volume bars take up bottom ~33%
                min: 0
                // Removed afterFit to ensure hidden axis doesn't take space
              }
            },
            onHover: (event, elements, chart) => {
              const { x, y } = event;
              chart.crosshair = { x, y };

              const timestamp = chart.scales.x.getValueForPixel(x);

              // Update data window
              const points = chart.getElementsAtEventForMode(event, 'index', { intersect: false }, true);
              if (points.length > 0) {
                const idx = points[0].index;
                const d = data[idx];
                const rsi = rsiValues[idx];
                updateDataWindow(symbol, { ...d, v: candle.v[idx] }, rsi);

                // Sync crosshair to RSI chart using timestamp
                if (rsiChartInstance) {
                  const targetX = rsiChartInstance.scales.x.getPixelForValue(timestamp);
                  rsiChartInstance.crosshair = { x: targetX, y: rsiChartInstance.scales.y.getPixelForValue(rsi) };
                  rsiChartInstance.draw();
                }
              }

              chart.draw();
            }
          },
          plugins: [crosshairPlugin, fibonacciPlugin, supportResistancePlugin]
        });

        // RSI Chart Initialization
        rsiChartInstance = new Chart(rCtx, {
          type: 'line',
          data: {
            datasets: [{
              label: 'RSI (14)',
              data: rsiData,
              borderWidth: 1.5,
              pointRadius: 0,
              fill: false,
              tension: 0.3,
              segment: {
                borderColor: ctx => {
                  const p1 = ctx.p1.parsed.y;
                  if (p1 > 70) return '#ef5350'; // Red for overbought
                  if (p1 < 30) return '#26a69a'; // Green for oversold
                  return '#7e57c2'; // Purple default
                }
              }
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: {
              padding: 0
            },
            plugins: {
              legend: { display: false },
              tooltip: { enabled: false },
              zoom: {
                pan: {
                  enabled: true,
                  mode: 'x',
                  onPan: ({ chart }) => handleZoomPan(chart, priceChart, data)
                },
                zoom: {
                  wheel: { enabled: true },
                  pinch: { enabled: true },
                  mode: 'x',
                  onZoom: ({ chart }) => handleZoomPan(chart, priceChart, data)
                },
                limits: {
                  x: {
                    min: minTime,
                    max: maxTime,
                    minRange: 1000 * 60 * 60 * 24 * 3
                  }
                }
              }
            },
            scales: {
              x: {
                type: 'time',
                min: minTime,
                max: maxTime,
                offset: true,
                grid: {
                  color: 'rgba(255, 255, 255, 0.05)',
                  borderColor: 'rgba(255, 255, 255, 0.1)'
                },
                ticks: {
                  display: true,
                  color: '#787b86',
                  font: { size: 11 }
                }
              },
              y: {
                position: 'right',
                min: 20,
                max: 80,
                afterFit: (axis) => { axis.width = 80; },
                grid: {
                  color: val => [30, 50, 70].includes(val.tick.value) ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                  borderColor: 'rgba(255, 255, 255, 0.1)'
                },
                ticks: {
                  color: '#787b86',
                  font: { size: 10 },
                  callback: (value) => [30, 50, 70].includes(value) ? value : null
                }
              },
              yDummy: {
                position: 'left',
                display: true,
                grid: { display: false },
                ticks: { display: false },
                afterFit: (axis) => { axis.width = 40; }
              }
            },
            onHover: (event, elements, chart) => {
              const { x, y } = event;
              chart.crosshair = { x, y };
              const timestamp = chart.scales.x.getValueForPixel(x);

              if (priceChart) {
                const targetX = priceChart.scales.x.getPixelForValue(timestamp);
                const idx = elements[0]?.index ?? chart.getElementsAtEventForMode(event, 'index', { intersect: false }, true)[0]?.index;
                const price = data[idx]?.c;
                if (price !== undefined) {
                  priceChart.crosshair = { x: targetX, y: priceChart.scales.y.getPixelForValue(price) };
                  priceChart.draw();
                }
              }
              chart.draw();
            }
          },
          plugins: [crosshairPlugin]
        });

        // Initial state for data window
        const lastIdx = data.length - 1;
        updateDataWindow(symbol, { ...data[lastIdx], v: candle.v[lastIdx] }, rsiValues[lastIdx]);

        // Initial scale
        autoScaleY(priceChart);

        // Add mouseleave listener to clear crosshairs
        pCtx.canvas.addEventListener('mouseleave', () => {
          if (priceChart) priceChart.crosshair = null;
          if (rsiChartInstance) rsiChartInstance.crosshair = null;
          // Restore latest data to window
          const lastIdx = data.length - 1;
          updateDataWindow(symbol, { ...data[lastIdx], v: candle.v[lastIdx] }, rsiValues[lastIdx]);
          if (priceChart) priceChart.draw();
          if (rsiChartInstance) rsiChartInstance.draw();
        });

        rCtx.canvas.addEventListener('mouseleave', () => {
          if (priceChart) priceChart.crosshair = null;
          if (rsiChartInstance) rsiChartInstance.crosshair = null;
          if (priceChart) priceChart.draw();
          if (rsiChartInstance) rsiChartInstance.draw();
        });

      } else {
        showError('Chart Data Unavailable');
      }
    } catch (e) {
      console.error("Chart Render Error:", e);
    }

    // Fetch news
    try {
      const newsRes = await fetch(`/api/stock-news?symbol=${symbol}`);
      allNews = await newsRes.json();
      renderNews();
    } catch (e) {
      console.error("News Fetch Error:", e);
      document.getElementById('news').innerHTML = '<p>Failed to load news.</p>';
    }

    // Fetch Financials
    await updateFinancials(symbol);

    // Fetch Options Stats
    await updateOptionsStats(symbol);

  } catch (error) {
    console.error('Error fetching stock data:', error);
  }
}

async function updateFinancials(symbol) {
  try {
    const res = await fetch(`/api/stock-financials?symbol=${symbol}`);
    const data = await res.json();
    lastFinancialData = data;

    // Financial Highlights
    const finGrid = document.getElementById('financials-grid');
    const financialData = data.financialData || {};
    const stats = [
      { label: 'Revenue', value: financialData.totalRevenue, growth: financialData.revenueGrowth },
      { label: 'Earnings (NI)', value: financialData.netIncomeToCommon, growth: financialData.earningsGrowth },
      { label: 'Operating Margin', value: financialData.operatingMargins, isPercent: true },
      { label: 'Return on Equity', value: financialData.returnOnEquity, isPercent: true }
    ];

    finGrid.innerHTML = stats.map(s => {
      let valStr = 'N/A';
      if (s.value !== undefined) {
        if (s.isPercent) valStr = (s.value * 100).toFixed(2) + '%';
        else valStr = formatNumber(s.value);
      }

      let growthStr = '';
      if (s.growth !== undefined) {
        const gVal = (s.growth * 100).toFixed(2);
        growthStr = `<span class="growth ${gVal >= 0 ? 'growth-up' : 'growth-down'}">${gVal >= 0 ? '↑' : '↓'} ${Math.abs(gVal)}% YoY</span>`;
      }

      return `
        <div class="financial-card">
          <h4>${s.label}</h4>
          <span class="value">${valStr}</span>
          ${growthStr}
        </div>
      `;
    }).join('');

    // Detailed Income Statement Table
    renderIncomeStatementTable(data);

    // Analyst Price Targets
    renderPriceTargets(data, financialData);

    // Forecasts
    const forecastGrid = document.getElementById('forecast-grid');
    const earningsTrend = data.earningsTrend?.trend || [];

    // Find next quarter (+1q) and full year (+1y)
    const nextQ = earningsTrend.find(t => t.period === '+1q');
    const fullYear = earningsTrend.find(t => t.period === '+1y');

    const forecasts = [
      { label: 'Next Quarter Est.', data: nextQ },
      { label: 'Full Year Est.', data: fullYear }
    ];

    forecastGrid.innerHTML = forecasts.map(f => {
      if (!f.data) return `<div class="financial-card"><h4>${f.label}</h4><span class="value">N/A</span></div>`;

      const eps = f.data.earningsEstimate?.avg;
      const rev = f.data.revenueEstimate?.avg;
      const epsGrowth = f.data.earningsEstimate?.growth;
      const revGrowth = f.data.revenueEstimate?.growth;

      return `
        <div class="financial-card">
          <h4>${f.label}</h4>
          <div style="margin-bottom: 8px;">
            <span style="font-size: 0.8em; color: var(--text-muted);">EPS:</span>
            <span class="value" style="display:inline;">${eps ? eps.toFixed(2) : 'N/A'}</span>
            ${epsGrowth ? `<span class="growth ${epsGrowth >= 0 ? 'growth-up' : 'growth-down'}" style="display:inline; margin-left: 5px;">(${(epsGrowth * 100).toFixed(1)}%)</span>` : ''}
          </div>
          <div>
            <span style="font-size: 0.8em; color: var(--text-muted);">Revenue:</span>
            <span class="value" style="display:inline;">${rev ? formatNumber(rev) : 'N/A'}</span>
            ${revGrowth ? `<span class="growth ${revGrowth >= 0 ? 'growth-up' : 'growth-down'}" style="display:inline; margin-left: 5px;">(${(revGrowth * 100).toFixed(1)}%)</span>` : ''}
          </div>
        </div>
      `;
    }).join('');

  } catch (error) {
    console.error('Error updating financials:', error);
    document.getElementById('financials-grid').innerHTML = '<div class="financial-card">Failed to load financial data</div>';
  }
}

async function updateOptionsStats(symbol) {
  try {
    const res = await fetch(`/api/stock-options?symbol=${symbol}`);
    const data = await res.json();

    if (data.expirations) {
      document.getElementById('options-expiry').innerText = `(Next 3 Expiries)`;
    }

    renderBarChart('callOiChart', 'callOi', data.callOi, 'oi', 'Call OI', '#2962ff');
    renderBarChart('putOiChart', 'putOi', data.putOi, 'oi', 'Put OI', '#ef5350');
    renderBarChart('callVolChart', 'callVol', data.callVol, 'volume', 'Call Volume', '#2962ff');
    renderBarChart('putVolChart', 'putVol', data.putVol, 'volume', 'Put Volume', '#ef5350');

  } catch (error) {
    console.error('Error fetching options stats:', error);
  }
}

function renderBarChart(canvasId, type, data, key, label, color) {
  const ctx = document.getElementById(canvasId).getContext('2d');

  if (type === 'callOi' && callOiChartInstance) callOiChartInstance.destroy();
  if (type === 'putOi' && putOiChartInstance) putOiChartInstance.destroy();
  if (type === 'callVol' && callVolChartInstance) callVolChartInstance.destroy();
  if (type === 'putVol' && putVolChartInstance) putVolChartInstance.destroy();

  const chartData = {
    labels: data.map(d => d.contract),
    datasets: [{
      label: label,
      data: data.map(d => d[key]),
      backgroundColor: color,
      borderRadius: 4,
      barThickness: 20
    }]
  };

  const newInstance = new Chart(ctx, {
    type: 'bar',
    data: chartData,
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1e222d',
          titleColor: '#d1d4dc',
          bodyColor: '#d1d4dc',
          borderColor: '#363c4e',
          borderWidth: 1
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#787b86', font: { size: 10 } }
        },
        y: {
          grid: { display: false },
          ticks: {
            color: '#d1d4dc',
            font: { size: 10 },
            callback: function (value) {
              const label = this.getLabelForValue(value);
              return label.length > 15 ? label.substring(0, 15) + '...' : label;
            }
          }
        }
      }
    }
  });

  if (type === 'callOi') callOiChartInstance = newInstance;
  if (type === 'putOi') putOiChartInstance = newInstance;
  if (type === 'callVol') callVolChartInstance = newInstance;
  if (type === 'putVol') putVolChartInstance = newInstance;
}

function renderPriceTargets(data, financialData) {
  const container = document.getElementById('target-container');
  const mean = financialData.targetMeanPrice;
  const high = financialData.targetHighPrice;
  const low = financialData.targetLowPrice;
  const current = financialData.currentPrice;

  if (!mean || !high || !low || !current) {
    container.innerHTML = ''; // Hide if no data
    return;
  }

  const upside = ((mean - current) / current) * 100;
  const upsideClass = upside >= 0 ? 'growth-up' : 'growth-down';

  // Calculate Marker Position
  // Range: Low to High
  const totalRange = high - low;
  const currentPos = ((current - low) / totalRange) * 100;
  const boundedPos = Math.max(0, Math.min(100, currentPos)); // Clamp to 0-100%

  container.innerHTML = `
    <div class="target-card">
      <div class="target-header">
        <h3>Analyst Price Target</h3>
        <div class="target-upside ${upsideClass}">${upside >= 0 ? '+' : ''}${upside.toFixed(1)}% Upside</div>
      </div>
      <div class="target-main">$${mean.toFixed(2)} <span style="font-size: 0.6em; color: var(--text-muted); font-weight: 400;">(Average)</span></div>
      
      <div class="target-range-container">
        <div class="target-labels">
          <span>Low: $${low.toFixed(2)}</span>
          <span>High: $${high.toFixed(2)}</span>
        </div>
        <div class="target-bar-bg">
          <div class="target-bar-fill" style="left: 0%; width: 100%;"></div>
          <div class="current-price-marker" style="left: ${boundedPos}%;" title="Current Price: $${current.toFixed(2)}"></div>
        </div>
      </div>
    </div>
  `;
}

function renderIncomeStatementTable(data) {
  const table = document.getElementById('income-statement-table');
  const history = currentISType === 'annual' ? data.incomeStatementHistory?.incomeStatementHistory : data.incomeStatementHistoryQuarterly?.incomeStatementHistory;

  if (!history || history.length === 0) {
    table.innerHTML = '<tr><td>No data available for this period.</td></tr>';
    return;
  }

  // Sort by date descending
  const periods = [...history].sort((a, b) => new Date(b.endDate) - new Date(a.endDate));

  const metrics = [
    { label: 'Total Revenue', key: 'totalRevenue' },
    { label: 'Cost of Revenue', key: 'costOfRevenue' },
    { label: 'Gross Profit', key: 'grossProfit' },
    { label: 'Operating Income', key: 'operatingIncome' },
    { label: 'Net Income', key: 'netIncome' },
    { label: 'EBIT', key: 'ebit' },
  ];

  let html = '<thead><tr><th class="header-cell">Metric</th>';
  periods.forEach(p => {
    const dateStr = currentISType === 'annual' ? new Date(p.endDate).getFullYear() : luxon.DateTime.fromISO(p.endDate).toFormat('LLL yyyy');
    html += `<th class="header-cell">${dateStr}</th>`;
  });
  html += '</tr></thead><tbody>';

  metrics.forEach(m => {
    html += `<tr><td class="metric-name">${m.label}</td>`;
    periods.forEach((p, i) => {
      const val = p[m.key];
      const valStr = val !== undefined ? formatNumber(val) : '—';

      // Calculate YoY growth if there's a previous period
      let growthStr = '';
      if (i < periods.length - 1) {
        const prevVal = periods[i + 1][m.key];
        if (prevVal && val) {
          const growth = ((val - prevVal) / Math.abs(prevVal)) * 100;
          growthStr = `<div class="metric-growth ${growth >= 0 ? 'growth-up' : 'growth-down'}">${growth >= 0 ? '+' : ''}${growth.toFixed(1)}%</div>`;
        }
      }

      html += `<td><div class="metric-value">${valStr}</div>${growthStr}</td>`;
    });
    html += '</tr>';
  });

  html += '</tbody>';
  table.innerHTML = html;
}

function formatNumber(num) {
  if (num === null || num === undefined) return '—';
  const absNum = Math.abs(num);
  let res = '0';
  if (absNum >= 1e12) res = (num / 1e12).toFixed(2) + 'T';
  else if (absNum >= 1e9) res = (num / 1e9).toFixed(2) + 'B';
  else if (absNum >= 1e6) res = (num / 1e6).toFixed(2) + 'M';
  else res = num.toLocaleString();
  return res;
}

function showError(msg) {
  if (chartInstance) chartInstance.destroy();
  const ctx = document.getElementById('stockChart').getContext('2d');
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.font = '16px Inter';
  ctx.fillStyle = '#787b86';
  ctx.textAlign = 'center';
  ctx.fillText(msg, ctx.canvas.width / 2, ctx.canvas.height / 2);
}

async function updatePrice() {
  try {
    const symbol = currentSymbol;
    const quoteRes = await fetch(`/api/stock-quote?symbol=${symbol}`);
    const quote = await quoteRes.json();
    if (quote && quote.c) {
      const changeClass = quote.dp >= 0 ? 'price-up' : 'price-down';
      const priceDisplay = document.getElementById('current-price');
      priceDisplay.className = `price-display ${changeClass}`;
      priceDisplay.innerHTML = `
        <span class="symbol">${symbol}</span>
        <span class="price">$${quote.c.toFixed(2)}</span>
        <span class="change">${quote.dp > 0 ? '+' : ''}${quote.dp.toFixed(2)}%</span>
      `;

      // Update last bar in chart with live price
      if (priceChart && priceChart.data.datasets[0].data.length > 0) {
        const dataset = priceChart.data.datasets[0].data;
        const lastPoint = dataset[dataset.length - 1];
        const quoteTime = (quote.t || Math.floor(Date.now() / 1000)) * 1000;
        const isSameDay = new Date(lastPoint.x).toDateString() === new Date(quoteTime).toDateString();

        if (isSameDay) {
          lastPoint.c = quote.c;
          lastPoint.h = Math.max(lastPoint.h, quote.h || quote.c);
          lastPoint.l = Math.min(lastPoint.l, quote.l || quote.c);
          priceChart.update('none');

          // Update data window if crosshair is NOT active
          if (!priceChart.crosshair) {
            updateDataWindow(symbol, { ...lastPoint, v: lastPoint.v }, null);
          }
        }
      }
    }
  } catch (error) {
    console.error('Error fetching price:', error);
  }
}

function renderNews() {
  const newsDiv = document.getElementById('news');
  const filtered = currentNewsFilter === 'all'
    ? allNews
    : allNews.filter(n => n.category === currentNewsFilter);

  if (filtered.length === 0) {
    newsDiv.innerHTML = '<p style="text-align: center; color: var(--text-muted); padding: 20px;">No items match this filter.</p>';
    return;
  }

  newsDiv.innerHTML = filtered.map(n => {
    const dateStr = luxon.DateTime.fromMillis(n.datetime).toRelative();
    const sourceClass = `tag-${n.source.toLowerCase().replace(/ /g, '-')}`;
    const categoryClass = `tag-${n.category.toLowerCase()}`;

    // Reuters is special
    const finalSourceClass = n.source.toLowerCase() === 'reuters' ? 'tag-reuters' : sourceClass;

    return `
      <div class="news-item">
        <div class="news-header">
          <a href="${n.url}" target="_blank" class="news-title">${n.headline}</a>
          <span class="news-tag ${categoryClass}">${n.category}</span>
        </div>
        <div class="news-meta">
          <span class="news-tag ${finalSourceClass}">${n.source}</span>
          <span>•</span>
          <span>${dateStr}</span>
        </div>
        ${n.summary ? `<div class="news-summary">${n.summary}</div>` : ''}
      </div>
    `;
  }).join('');
}

function filterNews(category) {
  currentNewsFilter = category;

  // Update UI chips
  document.querySelectorAll('#news-filters .filter-chip').forEach(chip => {
    chip.classList.toggle('active', chip.innerText.toLowerCase() === category.toLowerCase() || (category === 'all' && chip.innerText.toLowerCase() === 'all'));
  });

  renderNews();
}

setInterval(updateData, 5000); // System data
updateData();
updateStock();
setInterval(updatePrice, 60000); // Update price every minute

document.getElementById('stockChart').addEventListener('dblclick', resetZoom);