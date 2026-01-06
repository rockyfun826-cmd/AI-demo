const express = require('express');
const si = require('systeminformation');
const axios = require('axios');
const YahooFinance = require('yahoo-finance2').default; // Default is the class
const Parser = require('rss-parser');
const parser = new Parser();
const yahooFinance = new YahooFinance(); // Instantiate it

const app = express();

app.use(express.static('public'));

const FINNHUB_API_KEY = 'd5dloa9r01qur4it2m20d5dloa9r01qur4it2m2g'; // For news

app.get('/api/system-data', async (req, res) => {
  try {
    const cpuLoad = await si.currentLoad();
    const mem = await si.mem();
    const processes = await si.processes();
    const topProcesses = processes.list.sort((a, b) => b.cpu - a.cpu).slice(0, 10);

    res.json({
      cpu: cpuLoad.currentLoad,
      mem: mem,
      processes: topProcesses
    });
  } catch (error) {
    console.error('Error fetching system data:', error);
    res.status(500).json({ error: 'Failed to fetch data' });
  }
});

app.get('/api/stock-quote', async (req, res) => {
  try {
    const symbol = req.query.symbol || 'AVGO';
    const response = await axios.get(`https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_API_KEY}`);
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching quote:', error.response ? error.response.data : error.message);
    res.status(500).json({ error: 'Failed to fetch quote' });
  }
});

app.get('/api/stock-candle', async (req, res) => {
  try {
    const symbol = req.query.symbol || 'AVGO';
    const interval = req.query.interval || '1d'; // '1d' or '1wk'
    const now = new Date();
    // Yahoo Finance expects 'YYYY-MM-DD'
    const to = now.toISOString().split('T')[0];

    // 5 years for weekly, 1 year for daily
    const yearsBack = interval === '1wk' ? 5 : 1;
    const fromDate = new Date(now.setFullYear(now.getFullYear() - yearsBack));
    const from = fromDate.toISOString().split('T')[0];

    const queryOptions = { period1: from, period2: to, interval: interval };
    const result = await yahooFinance.historical(symbol, queryOptions);

    // Map to frontend expected format (same as MarketData/Finhub style)
    // t: timestamp (seconds), o: open, h: high, l: low, c: close
    const t = [];
    const o = [];
    const h = [];
    const l = [];
    const c = [];
    const v = [];

    result.forEach((quote) => {
      // Ensure date is valid and converting to seconds
      const timestamp = new Date(quote.date).getTime() / 1000;
      t.push(timestamp);
      o.push(parseFloat(quote.open.toFixed(2)));
      h.push(parseFloat(quote.high.toFixed(2)));
      l.push(parseFloat(quote.low.toFixed(2)));
      c.push(parseFloat(quote.close.toFixed(2)));
      v.push(quote.volume || 0);
    });

    res.json({
      s: 'ok',
      t: t,
      o: o,
      h: h,
      l: l,
      c: c,
      v: v
    });
  } catch (error) {
    console.error('Error fetching candle:', error);
    res.status(500).json({ error: 'Failed to fetch candle data', details: error.message });
  }
});

app.get('/api/stock-news', async (req, res) => {
  try {
    const symbol = req.query.symbol || 'AVGO';
    const to = new Date().toISOString().split('T')[0];
    const from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const newsPromises = [];

    // 1. Finnhub
    newsPromises.push(
      axios.get(`https://finnhub.io/api/v1/company-news?symbol=${symbol}&from=${from}&to=${to}&token=${FINNHUB_API_KEY}`)
        .then(resp => resp.data.map(item => ({
          source: 'Finnhub',
          category: 'News',
          headline: item.headline,
          url: item.url,
          datetime: item.datetime * 1000,
          summary: item.summary
        })))
        .catch(err => { console.error('Finnhub Error:', err.message); return []; })
    );

    // 2. Yahoo Finance (and Reuters)
    newsPromises.push(
      yahooFinance.search(symbol)
        .then(resp => (resp.news || []).map(item => {
          const isReuters = item.publisher && item.publisher.toLowerCase().includes('reuters');
          return {
            source: isReuters ? 'Reuters' : (item.publisher || 'Yahoo Finance'),
            category: 'News',
            headline: item.title,
            url: item.link,
            datetime: new Date(item.providerPublishTime).getTime(),
            summary: ''
          };
        }))
        .catch(err => { console.error('Yahoo News Error:', err.message); return []; })
    );

    // 3. Seeking Alpha RSS
    newsPromises.push(
      parser.parseURL(`https://seekingalpha.com/api/sa/combined/${symbol}.xml`)
        .then(feed => feed.items.map(item => ({
          source: 'Seeking Alpha',
          category: 'Opinion',
          headline: item.title,
          url: item.link,
          datetime: new Date(item.pubDate).getTime(),
          summary: item.contentSnippet || ''
        })))
        .catch(err => { console.error('Seeking Alpha Error:', err.message); return []; })
    );

    // 4. Stocktwits
    newsPromises.push(
      axios.get(`https://api.stocktwits.com/api/2/streams/symbol/${symbol}.json`, {
        headers: { 'User-Agent': 'Mozilla/5.0' }
      })
        .then(resp => (resp.data.messages || []).map(msg => ({
          source: 'Stocktwits',
          category: 'Social',
          headline: msg.body,
          url: `https://stocktwits.com/message/${msg.id}`,
          datetime: new Date(msg.created_at).getTime(),
          summary: ''
        })))
        .catch(err => { console.error('Stocktwits Error:', err.message); return []; })
    );

    const allNewsResults = await Promise.all(newsPromises);
    const aggregatedNews = allNewsResults.flat().sort((a, b) => b.datetime - a.datetime);

    res.json(aggregatedNews.slice(0, 30)); // Return top 30 aggregated items
  } catch (error) {
    console.error('Error in aggregate news:', error);
    res.status(500).json({ error: 'Failed to fetch aggregated news' });
  }
});

app.get('/api/stock-financials', async (req, res) => {
  try {
    const symbol = req.query.symbol || 'AVGO';
    const result = await yahooFinance.quoteSummary(symbol, {
      modules: ['financialData', 'earningsTrend', 'defaultKeyStatistics', 'incomeStatementHistory', 'incomeStatementHistoryQuarterly']
    });

    res.json(result);
  } catch (error) {
    console.error('Error fetching financials:', error);
    res.status(500).json({ error: 'Failed to fetch financial data', details: error.message });
  }
});

app.get('/api/stock-options', async (req, res) => {
  try {
    const symbol = req.query.symbol || 'AVGO';

    // 1. Get available expiration dates
    const initial = await yahooFinance.options(symbol);
    if (!initial || !initial.expirationDates || initial.expirationDates.length === 0) {
      return res.json({ oi: [], volume: [] });
    }

    // 2. Fetch the first 3 expirations for better data coverage
    const dates = initial.expirationDates.slice(0, 3);
    const optionPromises = dates.map(date =>
      yahooFinance.options(symbol, { date: date.toISOString().split('T')[0] })
        .catch(err => { console.error(`Error fetching options for ${date}:`, err); return null; })
    );

    const results = (await Promise.all(optionPromises)).filter(r => r !== null);

    let allContracts = [];
    results.forEach((expiry, idx) => {
      const target = (expiry.calls && expiry.puts) ? expiry : (expiry.options && expiry.options[0]);
      if (target) {
        const expiryDate = target.expirationDate;
        const calls = (target.calls || []).map(o => ({ ...o, type: 'Call', expiryDate }));
        const puts = (target.puts || []).map(o => ({ ...o, type: 'Put', expiryDate }));
        allContracts = allContracts.concat(calls, puts);
      }
    });

    // 3. Get current price for filtering
    const quote = await yahooFinance.quote(symbol);
    const currentPrice = quote.regularMarketPrice;
    const lowerBound = currentPrice * 0.5;
    const upperBound = currentPrice * 1.5;

    // Filter contracts by strike price range (+/- 50%)
    const filteredContracts = allContracts.filter(o => o.strike >= lowerBound && o.strike <= upperBound);

    // Separate datasets for Calls and Puts
    const callContracts = filteredContracts.filter(o => o.type === 'Call');
    const putContracts = filteredContracts.filter(o => o.type === 'Put');

    const mapper = (o) => ({
      strike: o.strike,
      type: o.type,
      oi: o.openInterest,
      volume: o.volume,
      premium: (o.lastPrice || 0) * (o.volume || 0) * 100,
      contract: `${o.strike}${o.type === 'Call' ? 'C' : 'P'} ${new Date(o.expiryDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
    });

    // Unusual Activity: Vol / OI > 1.0 and Volume > 10
    const unusualOptions = filteredContracts
      .filter(o => o.volume > (o.openInterest || 0) && o.volume > 10)
      .sort((a, b) => ((b.lastPrice || 0) * (b.volume || 0)) - ((a.lastPrice || 0) * (a.volume || 0)))
      .slice(0, 10)
      .map(mapper);

    res.json({
      callOi: callContracts.filter(o => o.openInterest > 0).sort((a, b) => b.openInterest - a.openInterest).slice(0, 10).map(mapper),
      putOi: putContracts.filter(o => o.openInterest > 0).sort((a, b) => b.openInterest - a.openInterest).slice(0, 10).map(mapper),
      callVol: callContracts.filter(o => o.volume > 0).sort((a, b) => b.volume - a.volume).slice(0, 10).map(mapper),
      putVol: putContracts.filter(o => o.volume > 0).sort((a, b) => b.volume - a.volume).slice(0, 10).map(mapper),
      unusualPremium: unusualOptions,
      expirations: dates.length,
      nearest: dates[0]
    });
  } catch (error) {
    console.error('Error fetching options:', error);
    res.status(500).json({ error: 'Failed to fetch options data' });
  }
});

const port = 3000;
app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});