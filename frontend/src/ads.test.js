let ads;
beforeEach(() => {
  jest.resetModules(); jest.useFakeTimers(); jest.setSystemTime(new Date('2026-12-26T10:00:00Z'));
  localStorage.clear(); process.env.REACT_APP_ADSENSE_CLIENT = 'ca-pub-test'; window.adsbygoogle = [];
  ads = require('./ads'); ads.initAds();
});
afterEach(() => { jest.useRealTimers(); document.querySelectorAll('script[src*="adsbygoogle"]').forEach(x => x.remove()); delete process.env.REACT_APP_ADSENSE_CLIENT; });
const breaks = () => window.adsbygoogle.filter(x => x.type === 'next');
test('three distinct completed games make an interstitial eligible; duplicate game IDs do not', () => {
  const next = jest.fn(); ads.countFinishedGame('a'); ads.countFinishedGame('a'); ads.countFinishedGame('b');
  ads.interstitialThen(next); expect(next).toHaveBeenCalledTimes(1); expect(breaks()).toHaveLength(0);
  ads.countFinishedGame('c'); ads.interstitialThen(next); expect(breaks()).toHaveLength(1);
  expect(next).toHaveBeenCalledTimes(1); breaks()[0].adBreakDone(); expect(next).toHaveBeenCalledTimes(2);
});
test('only an actually shown ad starts the three-minute cooldown and resets the match count', () => {
  ['a','b','c'].forEach(ads.countFinishedGame); ads.interstitialThen(jest.fn());
  const first = breaks()[0]; first.beforeAd(); first.adBreakDone();
  ['d','e','f'].forEach(ads.countFinishedGame); const next = jest.fn(); ads.interstitialThen(next);
  expect(next).toHaveBeenCalled(); expect(breaks()).toHaveLength(1);
  jest.advanceTimersByTime(180000); ads.interstitialThen(next); expect(breaks()).toHaveLength(2);
});
test('blocked or unanswered ad inventory never traps the next-game action', () => {
  ['a','b','c'].forEach(ads.countFinishedGame); const next = jest.fn(); ads.interstitialThen(next);
  jest.advanceTimersByTime(1500); expect(next).toHaveBeenCalledTimes(1);
  breaks()[0].adBreakDone(); expect(next).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('qz_games_since_ad')).toBe('3');
});
