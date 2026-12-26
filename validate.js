'use strict';
// The same schema checks run before publishing, importing and synchronizing.
function validateArchive(data) {
  const obj = x => x && typeof x === 'object' && !Array.isArray(x);
  const string = x => typeof x === 'string';
  const strings = x => Array.isArray(x) && x.every(string);
  const check = (ok,msg) => { if (!ok) throw Error('数据库校验失败，'+msg); };
  check(obj(data) && data.version===2 && Array.isArray(data.records) && data.records.length &&
    Array.isArray(data.vocabulary) && Number.isInteger(data.vocabularyVersion) &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.date) && string(data.week) && Array.isArray(data.history),
    '请选择完整的 GNC_AI.json（格式版本 2）。');
  const keys=new Set(), ids=new Set();
  for (const item of data.vocabulary) {
    check(strings(item) && item.length>=3 && item[0] && !keys.has(item[0]),'词表定义有误。');
    keys.add(item[0]);
  }
  check(['飞行器','GNC 功能','输出量','学习方法'].every(k=>keys.has(k)), '词表缺少基本维度。');
  for (const r of data.records) {
    check(obj(r) && strings([r.id,r.title,r.en,r.author,r.info,r.published,r.added,r.abstract]) &&
      r.id && r.title && !ids.has(r.id) && obj(r.tags) && Object.values(r.tags).every(strings) &&
      obj(r.links) && Object.values(r.links).every(string) && obj(r.details) &&
      Object.values(r.details).every(string),'记录字段不完整或项目 ID 重复。');
    ids.add(r.id);
  }
  return data;
}
if(typeof module!=='undefined') module.exports=validateArchive;
