/**
 * Standalone Source AO Client SDK
 * Served dynamically at /source-ao-sdk.js for https://comercialhmatiasps.com/source-ao/index.html
 */

export const SOURCE_AO_SDK_JS = `
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SourceAOClient = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class SourceAOClient {
    constructor(options = {}) {
      this.apiUrl = (options.apiUrl || window.location.origin).replace(/\\/+$/, '');
      this.apiKey = options.apiKey || '';
      this.token = options.token || localStorage.getItem('sao_auth_token') || '';
      this.user = null;
      this.eventSource = null;
      this.listeners = new Map();
      this.autoSyncTimer = null;
      this.lastSyncedRevision = 0;
      this.status = 'DISCONNECTED';

      // Load cached user if exists
      try {
        const cachedUser = localStorage.getItem('sao_auth_user');
        if (cachedUser) this.user = JSON.parse(cachedUser);
      } catch (e) {}

      // Nested namespaced APIs
      this.auth = {
        login: this.login.bind(this),
        register: this.register.bind(this),
        logout: this.logout.bind(this),
        getProfile: this.getProfile.bind(this),
      };

      this.sync = {
        push: this.pushSync.bind(this),
        pull: this.pullSync.bind(this),
        snapshot: this.getSnapshot.bind(this),
        status: this.getSyncStatus.bind(this),
        history: this.getSyncHistory.bind(this),
        exportCsvUrl: this.getSyncExportCsvUrl.bind(this),
        watch: this.startAutoSync.bind(this),
        unwatch: this.stopAutoSync.bind(this),
      };

      this.sourcing = {
        search: this.searchMaterials.bind(this),
        intelligence: this.searchIntelligence.bind(this),
        mission: this.procurementMission.bind(this),
        opportunities: this.getOpportunities.bind(this),
        catalog: this.getCatalog.bind(this),
        suppliers: this.getSuppliers.bind(this),
        createRequest: this.createSourcingRequest.bind(this),
        listRequests: this.listSourcingRequests.bind(this),
        trackRequest: this.trackSourcingRequest.bind(this),
        updateStatus: this.updateSourcingRequestStatus.bind(this),
        submitForm: this.submitWebsiteForm.bind(this),
        submitCommercialOrder: this.submitCommercialOrder.bind(this),
        searchGrounding: this.searchGrounding.bind(this),
        listForms: this.listWebsiteForms.bind(this),
        convertFormToRfq: this.convertFormToRfq.bind(this),
      };

      this.github = {
        inspectPr: this.inspectGithubPr.bind(this),
      };

      this.telemetry = {
        health: this.getHealth.bind(this),
        throughput: this.getThroughput.bind(this),
        simulateSpike: this.simulateSpike.bind(this),
      };

      this.realtime = {
        connect: this.connectRealtime.bind(this),
        disconnect: this.disconnectRealtime.bind(this),
        on: this.on.bind(this),
        off: this.off.bind(this),
        broadcast: this.broadcast.bind(this),
      };

      this.game = {
        getWorldState: this.getWorldState.bind(this),
        getCharacters: this.getCharacters.bind(this),
        saveCharacter: this.saveCharacter.bind(this),
      };

      if (options.autoConnectRealtime) {
        this.connectRealtime();
      }
    }

    _headers() {
      const headers = {
        'Content-Type': 'application/json',
      };
      if (this.token) {
        headers['Authorization'] = 'Bearer ' + this.token;
      }
      if (this.apiKey) {
        headers['x-api-key'] = this.apiKey;
      }
      return headers;
    }

    async _request(endpoint, options = {}) {
      const url = this.apiUrl + endpoint;
      const config = {
        method: options.method || 'GET',
        headers: { ...this._headers(), ...(options.headers || {}) },
      };
      if (options.body) {
        config.body = JSON.stringify(options.body);
      }
      const res = await fetch(url, config);
      const data = await res.json().catch(() => ({ status: res.statusText }));
      if (!res.ok) {
        throw new Error(data.error || 'Request failed with status ' + res.status);
      }
      return data;
    }

    // Auth
    async login(usernameOrEmail, password) {
      const res = await this._request('/api/auth/login', {
        method: 'POST',
        body: { identifier: usernameOrEmail, password }
      });
      if (res.token) {
        this.token = res.token;
        this.user = res.user;
        localStorage.setItem('sao_auth_token', this.token);
        localStorage.setItem('sao_auth_user', JSON.stringify(this.user));
        this._emit('auth:login', this.user);
      }
      return res;
    }

    async register(userData) {
      const res = await this._request('/api/auth/register', {
        method: 'POST',
        body: userData
      });
      if (res.token) {
        this.token = res.token;
        this.user = res.user;
        localStorage.setItem('sao_auth_token', this.token);
        localStorage.setItem('sao_auth_user', JSON.stringify(this.user));
        this._emit('auth:registered', this.user);
      }
      return res;
    }

    logout() {
      this.token = '';
      this.user = null;
      localStorage.removeItem('sao_auth_token');
      localStorage.removeItem('sao_auth_user');
      this._emit('auth:logout');
    }

    async getProfile() {
      const res = await this._request('/api/auth/me');
      this.user = res.user;
      return res.user;
    }

    // Sync
    async pushSync(collection, items, conflictResolution = 'merge') {
      const payload = {
        collection,
        items: Array.isArray(items) ? items : [items],
        conflictResolution,
        clientTimestamp: new Date().toISOString()
      };
      const res = await this._request('/api/sync/push', {
        method: 'POST',
        body: payload
      });
      if (res.newRevision) {
        this.lastSyncedRevision = res.newRevision;
      }
      this._emit('sync:pushed', res);
      return res;
    }

    async pullSync(collection, sinceRevision = null) {
      const rev = sinceRevision !== null ? sinceRevision : this.lastSyncedRevision;
      const res = await this._request('/api/sync/pull?collection=' + encodeURIComponent(collection) + '&sinceRevision=' + rev);
      if (res.latestRevision) {
        this.lastSyncedRevision = res.latestRevision;
      }
      this._emit('sync:pulled', res);
      return res;
    }

    async getSnapshot(collection) {
      return await this._request('/api/sync/snapshot/' + encodeURIComponent(collection));
    }

    async getSyncStatus() {
      return await this._request('/api/sync/status');
    }

    async getSyncHistory(options = {}) {
      const params = new URLSearchParams();
      if (options.limit) params.set('limit', String(options.limit));
      if (options.collection) params.set('collection', options.collection);
      const qs = params.toString();
      return await this._request('/api/sync/history' + (qs ? '?' + qs : ''));
    }

    getSyncExportCsvUrl(options = {}) {
      const params = new URLSearchParams();
      if (options.limit) params.set('limit', String(options.limit));
      if (options.collection) params.set('collection', options.collection);
      const qs = params.toString();
      return this.apiUrl + '/api/sync/history/export' + (qs ? '?' + qs : '');
    }

    // Source AO Sourcing & RFQ (Angola)
    async searchMaterials(query, location = 'Luanda') {
      const params = new URLSearchParams({ q: query || '', location });
      return await this._request('/api/search?' + params.toString());
    }

    async searchIntelligence(query, location = 'Luanda', options = {}) {
      const params = new URLSearchParams({ q: query || '', location });
      if (options.needed_by) params.set('needed_by', options.needed_by);
      if (options.quantity) params.set('quantity', String(options.quantity));
      return await this._request('/api/search-intelligence?' + params.toString());
    }

    async procurementMission(query, location = 'Luanda', options = {}) {
      const params = new URLSearchParams({ q: query || '', location });
      if (options.needed_by) params.set('needed_by', options.needed_by);
      if (options.quantity) params.set('quantity', String(options.quantity));
      return await this._request('/api/procurement-mission?' + params.toString());
    }

    async getOpportunities() {
      return await this._request('/api/opportunities');
    }

    async getCatalog() {
      return await this._request('/api/catalog');
    }

    async getSuppliers() {
      return await this._request('/api/suppliers');
    }

    async createSourcingRequest(payload) {
      return await this._request('/api/sourcing-requests', {
        method: 'POST',
        body: payload
      });
    }

    async listSourcingRequests() {
      return await this._request('/api/sourcing-requests');
    }

    async trackSourcingRequest(id, token) {
      const qs = token ? '?token=' + encodeURIComponent(token) : '';
      return await this._request('/api/sourcing-requests/' + encodeURIComponent(id) + qs);
    }

    async updateSourcingRequestStatus(id, status, options = {}) {
      return await this._request('/api/sourcing-requests/' + encodeURIComponent(id), {
        method: 'PATCH',
        body: { status, ...options }
      });
    }

    async submitWebsiteForm(payload) {
      return await this._request('/api/forms/submit', {
        method: 'POST',
        body: payload
      });
    }

    async submitCommercialOrder(payload) {
      return await this._request('/api/sourcing/commercial-order', {
        method: 'POST',
        body: payload
      });
    }

    async searchGrounding(query, location = 'Luanda', serviceArea = '') {
      return await this._request('/api/search/grounding', {
        method: 'POST',
        body: { query, location, serviceArea }
      });
    }

    async listWebsiteForms(options = {}) {
      const params = new URLSearchParams();
      if (options.limit) params.set('limit', String(options.limit));
      if (options.formType) params.set('formType', options.formType);
      const qs = params.toString();
      return await this._request('/api/forms/submissions' + (qs ? '?' + qs : ''));
    }

    async convertFormToRfq(id) {
      return await this._request('/api/forms/submissions/' + encodeURIComponent(id) + '/convert-to-rfq', {
        method: 'POST'
      });
    }

    async inspectGithubPr(repo, pr = 327) {
      const params = new URLSearchParams();
      if (repo) params.set('repo', repo);
      if (pr) params.set('pr', String(pr));
      return await this._request('/api/github/pr?' + params.toString());
    }

    // Telemetry & Health
    async getHealth() {
      return await this._request('/api/health');
    }

    async getThroughput() {
      return await this._request('/api/telemetry/throughput');
    }

    async simulateSpike(magnitude = 65) {
      return await this._request('/api/telemetry/simulate-spike', {
        method: 'POST',
        body: { magnitude }
      });
    }

    startAutoSync(collection, intervalMs = 15000, getDataFn, onRemoteDataFn) {
      this.stopAutoSync();
      this.autoSyncTimer = setInterval(async () => {
        try {
          if (typeof getDataFn === 'function') {
            const localData = await getDataFn();
            if (localData) {
              await this.pushSync(collection, localData);
            }
          }
          const pullRes = await this.pullSync(collection);
          if (pullRes && pullRes.items && pullRes.items.length > 0 && typeof onRemoteDataFn === 'function') {
            onRemoteDataFn(pullRes.items);
          }
        } catch (err) {
          console.error('[Source AO SDK] Auto-sync error:', err);
        }
      }, intervalMs);
    }

    stopAutoSync() {
      if (this.autoSyncTimer) {
        clearInterval(this.autoSyncTimer);
        this.autoSyncTimer = null;
      }
    }

    // Realtime (SSE)
    connectRealtime(options = {}) {
      if (this.eventSource) {
        this.eventSource.close();
      }

      const params = new URLSearchParams();
      if (this.token) params.set('token', this.token);
      if (this.apiKey) params.set('apiKey', this.apiKey);
      if (options.channel) params.set('channel', options.channel);
      params.set('clientOrigin', window.location.origin);

      const url = this.apiUrl + '/api/realtime/stream?' + params.toString();
      this.eventSource = new EventSource(url);

      this.eventSource.onopen = () => {
        this.status = 'CONNECTED';
        this._emit('realtime:connected', { timestamp: new Date().toISOString() });
      };

      this.eventSource.onerror = (err) => {
        this.status = 'DISCONNECTED';
        this._emit('realtime:error', err);
      };

      this.eventSource.onmessage = (e) => {
        try {
          const packet = JSON.parse(e.data);
          this._emit(packet.event, packet.data);
          this._emit('message', packet);
        } catch (err) {
          this._emit('message', e.data);
        }
      };
    }

    disconnectRealtime() {
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
        this.status = 'DISCONNECTED';
        this._emit('realtime:disconnected');
      }
    }

    async broadcast(message, payload = {}, channel = 'global') {
      return await this._request('/api/realtime/broadcast', {
        method: 'POST',
        body: { message, payload, channel }
      });
    }

    // Game Helpers
    async getWorldState() {
      return await this._request('/api/info');
    }

    async getCharacters() {
      return await this._request('/api/game/characters');
    }

    async saveCharacter(characterData) {
      return await this._request('/api/game/characters', {
        method: 'POST',
        body: characterData
      });
    }

    // Event Emitter
    on(event, handler) {
      if (!this.listeners.has(event)) {
        this.listeners.set(event, []);
      }
      this.listeners.get(event).push(handler);
      return () => this.off(event, handler);
    }

    off(event, handler) {
      if (!this.listeners.has(event)) return;
      const list = this.listeners.get(event).filter((fn) => fn !== handler);
      this.listeners.set(event, list);
    }

    _emit(event, data) {
      if (this.listeners.has(event)) {
        this.listeners.get(event).forEach((fn) => {
          try { fn(data); } catch (e) { console.error(e); }
        });
      }
      if (event !== '*' && this.listeners.has('*')) {
        this.listeners.get('*').forEach((fn) => {
          try { fn({ event, data }); } catch (e) { console.error(e); }
        });
      }
    }
  }

  return SourceAOClient;
}));
`;
