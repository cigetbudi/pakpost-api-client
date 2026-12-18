/** Dynamic values are synthetic test data, not secrets or production identifiers.
 * A fresh scope is created per command. WeakMap metadata never enters a script,
 * persisted environment, export or cloud payload. Same key is stable per scope.
 */
const aliases = Object.freeze({$randomUUID:'$guid'});
export const DYNAMIC_VARIABLES=Object.freeze({
  $guid:'Random UUID v4', $randomUUID:'Random UUID v4 (alias)',
  $timestamp:'Unix timestamp in seconds', $isoTimestamp:'ISO 8601 UTC timestamp',
  $randomInt:'Random integer (0–1000)', $randomEmail:'Synthetic example.test email',
  $randomHex:'16 lowercase hexadecimal characters', $randomNumeric:'12 decimal digits',
  $randomFirstName:'Synthetic first name', $randomLastName:'Synthetic last name', $randomFullName:'Synthetic full name',
  $randomPhoneNumber:'Synthetic US reserved phone number', $randomCity:'Synthetic city name', $randomCountry:'Country name', $randomPassword:'Random test password',
  $randomBoolean:'Random boolean', $randomColor:'Random color', $randomIP:'Documentation IPv4 address',
  $randomAlphaNumeric:'Random alphanumeric character', $randomHexColor:'Random RGB color', $randomMACAddress:'Locally administered MAC address',
  $randomIPV6:'Documentation IPv6 address', $randomUserName:'Synthetic username', $randomDomainName:'Synthetic domain', $randomUrl:'Synthetic URL',
  $randomCompanyName:'Synthetic company name', $randomJobTitle:'Synthetic job title', $randomStreetAddress:'Synthetic street address', $randomZipCode:'Synthetic postal code',
  $randomCountryCode:'Country code', $randomCurrencyCode:'Currency code', $randomPrice:'Synthetic decimal price', $randomProductName:'Synthetic product',
  $randomWord:'Random sample word', $randomWords:'Sample words', $randomLoremWord:'Sample word', $randomLoremSentence:'Sample sentence', $randomLoremParagraph:'Sample paragraph',
  $randomDatePast:'Past ISO date', $randomDateFuture:'Future ISO date', $randomDateRecent:'Recent ISO date', $randomWeekday:'Weekday', $randomMonth:'Month',
});
export const isDynamicVariable=key=>Object.hasOwn(DYNAMIC_VARIABLES,key);
const scopes=new WeakMap();
export function dynamicVariableScope(values={}, shareWith){
  if(scopes.has(values)&&!shareWith)return values;
  const copy={...values};
  scopes.set(copy,scopes.get(shareWith)||{cache:new Map(),now:Date.now()});
  return copy;
}
function bytes(count){
  const data=new Uint8Array(count);
  if(!globalThis.crypto?.getRandomValues)throw Error('Secure random is unavailable in this runtime');
  return globalThis.crypto.getRandomValues(data);
}
const hex=data=>Array.from(data,n=>n.toString(16).padStart(2,'0')).join('');
function uuid(){
  const b=bytes(16);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  const h=hex(b);return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
function randomInt(max){
  const span=max+1, limit=65536-65536%span;
  for(let i=0;i<128;i++){
    const b=bytes(2),n=(b[0]<<8)|b[1];
    if(n<limit)return n%span;
  }
  throw Error('Could not generate random test data');
}
export function dynamicValue(key,scope){
  if(!isDynamicVariable(key))throw Error(`Unsupported dynamic variable: ${key}`);
  const state=scopes.get(scope);
  if(!state)throw Error('Dynamic variable requires a request scope');
  const name=Object.hasOwn(aliases,key)?aliases[key]:key;
  if(state.cache.has(name))return state.cache.get(name);
  let value;
  switch(name){
    case '$guid':value=uuid();break;
    case '$timestamp':value=String(Math.floor(state.now/1000));break;
    case '$isoTimestamp':value=new Date(state.now).toISOString();break;
    case '$randomInt':value=String(randomInt(1000));break;
    case '$randomEmail':value=`test-${hex(bytes(8))}@example.test`;break;
    case '$randomHex':value=hex(bytes(8));break;
    case '$randomNumeric':value=Array.from({length:12},()=>randomInt(9)).join('');break;
    case '$randomFirstName':value=['Alex','Jordan','Taylor','Sam'][randomInt(3)];break;
    case '$randomLastName':value=['Morgan','River','Lee','Case'][randomInt(3)];break;
    case '$randomFullName':value=dynamicValue('$randomFirstName',scope)+' '+dynamicValue('$randomLastName',scope);break;
    case '$randomPhoneNumber':value='202-555-01'+String(randomInt(99)).padStart(2,'0');break;
    case '$randomCity':value=['Springfield','Riverside','Fairview','Lakeside'][randomInt(3)];break;
    case '$randomCountry':value=['Indonesia','Japan','Canada','Brazil'][randomInt(3)];break;
    case '$randomPassword':value='Aa1!'+hex(bytes(12));break;
    case '$randomBoolean':value=String(Boolean(randomInt(1)));break;
    case '$randomColor':value=['red','green','blue','orange'][randomInt(3)];break;
    case '$randomIP':value='192.0.2.'+String(randomInt(253)+1);break;
    case '$randomAlphaNumeric':value='0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[randomInt(61)];break;
    case '$randomHexColor':value='#'+hex(bytes(3));break;
    case '$randomMACAddress':value=['02',...Array.from(bytes(5),x=>x.toString(16).padStart(2,'0'))].join(':');break;
    case '$randomIPV6':value='2001:db8::'+hex(bytes(2));break;
    case '$randomUserName':value='test_'+hex(bytes(4));break;
    case '$randomDomainName':value='test-'+hex(bytes(3))+'.example.test';break;
    case '$randomUrl':value='https://'+dynamicValue('$randomDomainName',scope)+'/';break;
    case '$randomCompanyName':value='Example '+['Systems','Labs','Works','Studio'][randomInt(3)];break;
    case '$randomJobTitle':value=['Engineer','Analyst','Designer','Tester'][randomInt(3)];break;
    case '$randomStreetAddress':value=String(randomInt(999)+1)+' Example Street';break;
    case '$randomZipCode':value=Array.from({length:5},()=>randomInt(9)).join('');break;
    case '$randomCountryCode':value=['ID','JP','CA','BR'][randomInt(3)];break;
    case '$randomCurrencyCode':value=['IDR','USD','EUR','JPY'][randomInt(3)];break;
    case '$randomPrice':value=(randomInt(9999)/100).toFixed(2);break;
    case '$randomProductName':value=['Sample Notebook','Test Cable','Demo Keyboard','Example Lamp'][randomInt(3)];break;
    case '$randomWord':case '$randomLoremWord':value=['lorem','ipsum','dolor','sit','amet'][randomInt(4)];break;
    case '$randomWords':value='lorem ipsum dolor';break;
    case '$randomLoremSentence':value='Lorem ipsum dolor sit amet.';break;
    case '$randomLoremParagraph':value='Lorem ipsum dolor sit amet. Consectetur adipiscing elit.';break;
    case '$randomDatePast':case '$randomDateFuture':case '$randomDateRecent':value=new Date(state.now+(name==='$randomDateFuture'?1:-1)*(randomInt(name==='$randomDateRecent'?6:364)+1)*86400000).toISOString();break;
    case '$randomWeekday':value=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][randomInt(6)];break;
    case '$randomMonth':value=['January','February','March','April','May','June','July','August','September','October','November','December'][randomInt(11)];break;
    default:throw Error('Unsupported dynamic variable');
  }
  state.cache.set(name,value);return value;
}

export function dynamicScriptValues(scope){
  const state=scopes.get(scope);
  if(!state)throw Error('Dynamic variable requires a request scope');
  return state.scriptValues??=Object.freeze(Object.fromEntries(Object.keys(DYNAMIC_VARIABLES).map(key=>[key,dynamicValue(key,scope)])));
}
