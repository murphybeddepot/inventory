// The numeric Bedrock IDs and QR payloads remain stable when a display name changes.
const heroes = {
  '001':'Sojourner Truth','002':'Benjamin Franklin','003':'Clara Barton','004':'Frederick Douglass',
  '005':'Abraham Lincoln','006':'Harriet Tubman','007':'George Washington','008':'Dwight D. Eisenhower',
  '009':'Rosa Parks','010':'Neil Armstrong','011':'Grace Hopper','012':'Jackie Robinson',
};
export const heroName=id=>heroes[String(id).padStart(3,'0')]||'';
// Named locations on the signs being installed. Each entry contains the number of bays in use.
export const signedRows=[
  {name:'Washington',aisle:'007',hero:'George Washington',bays:11},
  {name:'Tubman',aisle:'006',hero:'Harriet Tubman',bays:6},
  {name:'Lincoln',aisle:'005',hero:'Abraham Lincoln',bays:6},
  {name:'Parks',aisle:'009',hero:'Rosa Parks',bays:6},
];
export function signedRowForKey(key){
  return signedRows.find(row=>row.name.toUpperCase()===key);
}
export function signedLabel(id){
  const [key,bay,...extra]=id.split('.'),row=signedRowForKey(key);
  return !!row&&!extra.length&&(bay==='ROW'||(/^\d{3}$/.test(bay)&&Number(bay)>=1&&Number(bay)<=row.bays));
}
export function rackAisles(response){
  if(response?.ok!==true||response.warn)throw Error('Bedrock could not read the warehouse map. Try again.');
  // Bedrock itself uses this floor plan until a shared layout is saved.
  const aisles=response.layout===null?Object.keys(heroes).sort().map(id=>({
    id,bayStart:1,bayCount:['005','006'].includes(id)?6:14
  })):response.layout?.aisles;
  if(!Array.isArray(aisles)||!aisles.length)throw Error('Bedrock returned an empty warehouse map.');
  const seen=new Set();
  return aisles.map(a=>{
    const raw=String(a.id).toUpperCase(),id=/^\d{1,3}$/.test(raw)?raw.padStart(3,'0'):raw,start=Number(a.bayStart??1),count=Number(a.bayCount);
    if(!/^(?:[0-9]{3}|[A-Z]{2,8})$/.test(id)||seen.has(id)||!Number.isInteger(start)||!Number.isInteger(count)||start<1||count<1||start+count>1000)
      throw Error('Bedrock returned an invalid aisle or bay range.');
    seen.add(id);return {id,start,count};
  });
}
const prefix='/production-desk/api/rack-labels.pdf?bins=';
export function rackLabelPath(bins){return prefix+bins.join(',');}
export function rackLabelIds(path){
  if(typeof path!=='string'||!path.startsWith(prefix)||path.length>4000)return null;
  const ids=path.slice(prefix.length).split(',');
  return ids.length<=300&&new Set(ids).size===ids.length&&ids.every(id=>signedRowForKey(id.split('.')[0])?signedLabel(id):/^(?:[0-9]{3}|[A-Z]{2,8})\.(?:[0-9]{3}|ROW)$/.test(id))?ids:null;
}

export function signedLocation(row,bay) {
  if(!row||!Number.isInteger(bay)||bay<1||bay>row.bays)return '';
  return (row.aisle||row.name.toUpperCase())+'.'+String(bay).padStart(3,'0');
}
export function parseSignedLocation(value) {
  const match=String(value||'').trim().toUpperCase().match(/^([A-Z]+|\d{1,3})[.\-_/](\d{1,3})$/);
  if(!match)return null;
  const row=signedRows.find(r=>r.name.toUpperCase()===match[1]||r.aisle===match[1].padStart(3,'0'));
  const bay=Number(match[2]);
  return signedLocation(row,bay)?{row,bay}:null;
}
