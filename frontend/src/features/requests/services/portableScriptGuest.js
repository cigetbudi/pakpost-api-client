// This string is evaluated exclusively in the existing QuickJS guest.
// Do not pass host functions, credentials, network or filesystem handles here.
export const portableScriptGuest = String.raw`
      const __portableUnsupported = name => () => {throw Error(name+' is not supported by the Pakpost sandbox');};
      const __portableHeaderEntries = headers => Object.entries(headers||{}).filter(([,v])=>typeof v!=='function');
      const __portableHeader = (headers,key) => __portableHeaderEntries(headers).find(([name])=>name.toLowerCase()===String(key).toLowerCase())?.[1];
      const __portableParseBody = (body,headers) => {
        if(typeof body!=='string')return body;
        if(/(?:\/|\+)json\b/i.test(String(__portableHeader(headers,'content-type')||''))) {try{return JSON.parse(body)}catch{}}
        return body;
      };
      const __portableReqHeaders = () => Object.fromEntries(__portableHeaderEntries(pm.request?.headers));
      const __portableSetHeader = (key,value) => {
        if(input.phase!=='pre')throw Error('Request headers can only be changed in a pre-request script');
        pm.request.headers.upsert({key,value});
      };
      const __portableReqUrl = () => pm.variables.replaceIn(pm.request?.url?.raw??pm.request?.url??'');
      const __portableReqBody = () => {
        const b=pm.request?.body;
        return __portableParseBody(b?.mode==='raw'?b.raw:b,{...(pm.request?.contentType?{'content-type':pm.request.contentType}:{}),...__portableReqHeaders()});
      };
      const __portableResponse = () => {if(!pm.response)throw Error('Response is unavailable before the request is sent');return pm.response;};
      const req = {
        getUrl:__portableReqUrl,getMethod:()=>pm.request?.method,
        getHeader:key=>__portableHeader(__portableReqHeaders(),key),getHeaders:__portableReqHeaders,
        setHeader:__portableSetHeader,getBody:__portableReqBody,
        get url(){return this.getUrl()},get method(){return this.getMethod()},get headers(){return this.getHeaders()},get body(){return this.getBody()},
        setUrl:__portableUnsupported('req.setUrl'),setMethod:__portableUnsupported('req.setMethod'),setBody:__portableUnsupported('req.setBody'),deleteHeader:__portableUnsupported('req.deleteHeader'),setHeaders:__portableUnsupported('req.setHeaders')
      };
      const res = input.response?{
        getStatus:()=>__portableResponse().code,getStatusText:()=>input.response.reasonPhrase??input.response.statusText??'',
        getHeader:key=>__portableHeader(input.response.headers,key),getHeaders:()=>Object.fromEntries(__portableHeaderEntries(input.response.headers)),
        getBody:()=>__portableParseBody(input.response.body,input.response.headers),getResponseTime:()=>input.response.elapsedMs,
        get status(){return this.getStatus()},get statusText(){return this.getStatusText()},get headers(){return this.getHeaders()},get body(){return this.getBody()},get responseTime(){return this.getResponseTime()}
      }:null;
      const bru = {
        getEnvVar:pm.environment.get,setEnvVar:pm.environment.set,hasEnvVar:pm.environment.has,deleteEnvVar:pm.environment.unset,getAllEnvVars:pm.environment.toObject,
        getCollectionVar:pm.collectionVariables.get,setCollectionVar:pm.collectionVariables.set,hasCollectionVar:pm.collectionVariables.has,deleteCollectionVar:pm.collectionVariables.unset,getAllCollectionVars:pm.collectionVariables.toObject,
        getVar:k=>__local[String(k)],setVar:pm.variables.set,hasVar:k=>__has(__local,k),deleteVar:pm.variables.unset,getAllVars:()=>({...__local}),
        interpolate:pm.variables.replaceIn,getIterationVar:pm.iterationData.get,
        sendRequest:__portableUnsupported('bru.sendRequest'),runRequest:__portableUnsupported('bru.runRequest'),getGlobalEnvVar:__portableUnsupported('bru.getGlobalEnvVar'),setGlobalEnvVar:__portableUnsupported('bru.setGlobalEnvVar'),getProcessEnv:__portableUnsupported('bru.getProcessEnv')
      };
      const test = (name,fn) => pm.test(name,()=>{const value=fn();if(value&&typeof value.then==='function')throw Error('Async tests are not supported');});
      const expect = pm.expect;
      const insomnia = {
        environment:{...pm.environment,replaceIn:pm.variables.replaceIn},baseEnvironment:{...pm.collectionVariables,replaceIn:pm.variables.replaceIn},collectionVariables:{...pm.collectionVariables,replaceIn:pm.variables.replaceIn},variables:pm.variables,iterationData:pm.iterationData,
        test,expect,
        request:{
          get method(){return req.method},set method(_){throw Error('insomnia.request.method mutation is not supported')},
          get url(){return req.url},set url(_){throw Error('insomnia.request.url mutation is not supported')},
          get headers(){return Object.entries(req.headers).map(([key,value])=>({key,value}))},
          addHeader:({key,value})=>__portableSetHeader(key,value),removeHeader:__portableUnsupported('insomnia.request.removeHeader'),
          body:{get raw(){const b=pm.request?.body;return typeof b==='string'?b:b?.raw??''},update:__portableUnsupported('insomnia.request.body.update')},
          auth:{update:__portableUnsupported('insomnia.request.auth.update')}
        },
        response:input.response?{
          code:res.status,status:res.status,statusText:res.statusText,responseTime:res.responseTime,
          json:pm.response.json,text:pm.response.text,
          headers:Object.entries(res.headers).map(([key,value])=>({key,value}))
        }:null,
        sendRequest:__portableUnsupported('insomnia.sendRequest')
      };
`;
