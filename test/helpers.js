const { io: ioc } = require('socket.io-client');
function client(url) { return ioc(url, { transports: ['websocket'], forceNew: true }); }
function emit(s, ev, payload) { return new Promise(res => s.emit(ev, payload, res)); }
function nextState(s) { return new Promise(res => s.once('state', res)); }
const wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = { client, emit, nextState, wait };
