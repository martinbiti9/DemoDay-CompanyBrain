// Extrai texto de arquivos do Company Brain para leitura do jogo e do RAG.
const AdmZip = require('adm-zip');

const TEXT_EXT = /\.(md|markdown|txt|csv|tsv|json|html?|xml|yaml|yml)$/i;

function decodeEntities(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function docxToText(buf) {
  try {
    const zip = new AdmZip(buf);
    const entry = zip.getEntry('word/document.xml');
    if (!entry) return '';
    const xml = entry.getData().toString('utf8');
    return decodeEntities(xml.replace(/<w:tab\/>/g, '\t').replace(/<\/w:p>/g, '\n').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim();
  } catch { return ''; }
}
function bufferToText(buf, name = '', mime = '') {
  if (!buf) return '';
  if (/\.docx$/i.test(name) || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return docxToText(buf);
  if (TEXT_EXT.test(name) || /^text\//.test(mime) || mime === 'application/json' || !/\.[a-z0-9]{2,5}$/i.test(name)) {
    return buf.toString('utf8').replace(/^﻿/, '');
  }
  return '';
}
function isReadable(name = '', mime = '') {
  return TEXT_EXT.test(name) || /\.docx$/i.test(name) || /^text\//.test(mime) || /google-apps\.(document|spreadsheet)/.test(mime) || !/\.[a-z0-9]{2,5}$/i.test(name);
}
function mimeFor(name) {
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
  return ({ md: 'text/markdown; charset=utf-8', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', json: 'application/json',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pdf: 'application/pdf', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', png: 'image/png', jpg: 'image/jpeg' })[ext.toLowerCase()] || 'application/octet-stream';
}
module.exports = { bufferToText, docxToText, isReadable, mimeFor };
