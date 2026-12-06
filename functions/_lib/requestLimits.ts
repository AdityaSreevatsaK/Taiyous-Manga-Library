// Best-effort bounded isolate-local defence; not a distributed Cloudflare WAF.
const buckets=new Map<string,{count:number;until:number}>();
export function allowRequest(key:string,limit:number,windowMs=60000,now=Date.now()):boolean{
 for(const [k,v] of buckets)if(v.until<=now)buckets.delete(k);
 const prior=buckets.get(key);
 if(prior){if(prior.count>=limit)return false;prior.count++;return true;}
 if(buckets.size>=1024)buckets.delete(buckets.keys().next().value!);
 buckets.set(key,{count:1,until:now+windowMs});return true;
}
export function clientBucket(request:Request){
 const ip=request.headers.get('CF-Connecting-IP')??'unknown';
 return /^[a-f0-9:.]{1,45}$/i.test(ip)?ip:'unknown';
}
