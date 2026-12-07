(function () {
  let config = {
    enabled: false,
    ga4MeasurementId: '',
    gtmContainerId: '',
    metaPixelId: '',
    trackInternalAccess: true,
    anonymizeIp: true,
    events: {
      pageView: true,
      login: true,
      leadSubmit: true,
      roomCreate: true,
      roomJoin: true,
      stageAdvance: true,
      ragQuery: true,
      demoStep: true,
      liveDay: true
    }
  };

  let scriptsInjected = {
    ga4: '',
    gtm: '',
    pixel: ''
  };
  const recentEvents = [];
  // Telas de participante (mesa e link de decisão): pessoas entram sem login e sem consentimento de rastreamento (LGPD).
  const rotaParticipante = () => /^#\/(mesa|d\/)/.test(window.location.hash || '');

  function injectGa4(measurementId, anonymizeIp) {
    if (!measurementId || scriptsInjected.ga4 === measurementId) return;
    scriptsInjected.ga4 = measurementId;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', measurementId, {
      anonymize_ip: Boolean(anonymizeIp),
      send_page_view: false
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
    document.head.appendChild(script);
  }

  function injectGtm(containerId) {
    if (!containerId || scriptsInjected.gtm === containerId) return;
    scriptsInjected.gtm = containerId;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(containerId);
    document.head.appendChild(script);
  }

  function injectMetaPixel(pixelId) {
    if (!pixelId || scriptsInjected.pixel === pixelId) return;
    scriptsInjected.pixel = pixelId;
    if (!window.fbq) {
      const n = (window.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      });
      if (!window._fbq) window._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      const t = document.createElement('script');
      t.async = true;
      t.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(t);
    }
    window.fbq('init', pixelId);
  }

  function configure(nextConfig) {
    if (!nextConfig || typeof nextConfig !== 'object') return config;
    config = {
      ...config,
      ...nextConfig,
      events: {
        ...config.events,
        ...(nextConfig.events || {})
      }
    };
    if (config.enabled && !rotaParticipante()) {
      if (config.ga4MeasurementId) injectGa4(config.ga4MeasurementId, config.anonymizeIp);
      if (config.gtmContainerId) injectGtm(config.gtmContainerId);
      if (config.metaPixelId) injectMetaPixel(config.metaPixelId);
    }
    return config;
  }

  function isEventEnabled(eventKey) {
    if (!config.events) return true;
    if (config.events[eventKey] === undefined) return true;
    return Boolean(config.events[eventKey]);
  }

  function track(eventKey, payload = {}) {
    if (!isEventEnabled(eventKey) || rotaParticipante()) return;

    const entry = {
      eventKey,
      payload,
      timestamp: Date.now()
    };
    recentEvents.unshift(entry);
    if (recentEvents.length > 100) recentEvents.pop();

    if (config.enabled) {
      if (typeof window.gtag === 'function' && config.ga4MeasurementId) {
        window.gtag('event', eventKey, payload);
      } else if (Array.isArray(window.dataLayer) && config.gtmContainerId) {
        window.dataLayer.push({ event: eventKey, ...payload });
      }
      if (typeof window.fbq === 'function' && config.metaPixelId) {
        window.fbq('trackCustom', eventKey, payload);
      }
    }

    if (config.trackInternalAccess && window.CompanyBrainAuth && typeof window.CompanyBrainAuth.logAccessEvent === 'function') {
      if (eventKey !== 'pageView') {
        window.CompanyBrainAuth.logAccessEvent({
          type: eventKey,
          route: payload.route || window.location.hash || '#/',
          roomCode: payload.roomCode || '',
          detail: payload.detail || JSON.stringify(payload).slice(0, 180)
        });
      }
    }
  }

  function trackPageView(route, title) {
    if (!isEventEnabled('pageView')) return;
    track('pageView', {
      route: route || window.location.hash || '#/',
      page_title: title || document.title
    });
    if (config.trackInternalAccess && window.CompanyBrainAuth && typeof window.CompanyBrainAuth.logAccessEvent === 'function') {
      window.CompanyBrainAuth.logAccessEvent({
        type: 'page_view',
        route: route || window.location.hash || '#/',
        detail: title || document.title
      });
    }
  }

  function getConfig() {
    return JSON.parse(JSON.stringify(config));
  }

  function getRecentEvents() {
    return recentEvents.slice();
  }

  window.CompanyBrainAnalytics = {
    configure,
    track,
    trackPageView,
    getConfig,
    getRecentEvents
  };
})();
