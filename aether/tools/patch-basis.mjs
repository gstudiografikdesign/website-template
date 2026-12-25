// The stock transcoder builds its bindings with `new Function`, which would force 'unsafe-eval' into the
// Content Security Policy. This swaps the two generators for equivalent closures.
// Run after updating three: node tools/patch-basis.mjs
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const from = 'node_modules/three/examples/jsm/libs/basis/', to = 'public/basis/';
mkdirSync(to, { recursive: true });
copyFileSync(`${from}basis_transcoder.wasm`, `${to}basis_transcoder.wasm`);
let s = readFileSync(`${from}basis_transcoder.js`, 'utf8');
const a = s.indexOf('function craftInvokerFunction('), tail = 'return createNamedFunction(humanName,invokerFn)}', b = s.indexOf(tail, a);
if (a < 0 || b < 0) throw new Error('transcoder layout changed, check the patch');
const closure = `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){
var n=argTypes.length-2;if(n<0)throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!");
var method=argTypes[1]!==null&&classType!==null,stack=usesDestructorStack(argTypes),returns=argTypes[0].name!=="void";
var invokerFn=function(...args){
if(args.length!==n)throwBindingError("function "+humanName+" called with "+args.length+" arguments, expected "+n);
var destructors=stack?[]:null,wired=[],call=[cppTargetFunc],self;
if(method){self=argTypes[1]["toWireType"](destructors,this);call.push(self)}
for(var i=0;i<n;++i){wired[i]=argTypes[i+2]["toWireType"](destructors,args[i]);call.push(wired[i])}
var rv=cppInvokerFunc(...call);
if(stack)runDestructors(destructors);else for(var j=method?1:2;j<argTypes.length;++j){var d=argTypes[j].destructorFunction;if(d!==null)d(j===1?self:wired[j-2])}
if(returns)return argTypes[0]["fromWireType"](rv)};
return createNamedFunction(humanName,invokerFn)}`;
s = s.slice(0, a) + closure + s.slice(b + tail.length);

const c = s.indexOf('var functionBody=`return function (obj, func, destructorsRef, args)'), end = 'var invokerFunction=newFunc(Function,params)(...args);', d = s.indexOf(end, c);
if (c < 0 || d < 0) throw new Error('transcoder layout changed, check the patch');
s = `${s.slice(0, c)}var invokerFunction=function(obj,func,destructorsRef,args){
var list=[],offset=0;for(var i=0;i<argCount;++i){list.push(types[i].readValueFromPointer(args+offset));offset+=types[i]["argPackAdvance"]}
var rv=kind===1?new func(...list):kind===0?func.call(obj,...list):func.call(...list);
if(!retType.isVoid)return emval_returnValue(retType,destructorsRef,rv)};${s.slice(d + end.length)}`;
if (s.includes('newFunc(Function')) throw new Error('code generation left in the transcoder');
writeFileSync(`${to}basis_transcoder.js`, s);
