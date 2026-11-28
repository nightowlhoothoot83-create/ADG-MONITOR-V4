import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeContentForSignature as normalize} from '../src/quality.js';
const address='team@example.com';
const encode=(value,key)=>key.toString(16).padStart(2,'0')+[...new TextEncoder().encode(value)].map(b=>(b^key).toString(16).padStart(2,'0')).join('');
const source=`<p>Contact <a href="mailto:${address}" class="contact">${address}</a></p><script src="/script.js"></script>`;
function protectedPage(email=address,key=23){return `<p>Contact <a href="/cdn-cgi/l/email-protection#${encode(email,key)}" class="contact"><span class="__cf_email__" data-cfemail="${encode(email,key+1)}">[email&#160;protected]</span></a></p><script data-cfasync="false" src="/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js"></script><script src="/script.js"></script>`;}
test('random email protection keys compare identically to the reviewed address',()=>{
 for(const key of [1,23,127,250])assert.equal(normalize(protectedPage(address,key)),normalize(source));
});
test('actual contact, text, style and application script changes remain detectable',()=>{
 for(const html of [protectedPage('other@example.com'),protectedPage().replace('Contact','Changed'),protectedPage()+'<style>body{color:red}</style>',protectedPage().replace('/script.js','/other.js')])assert.notEqual(normalize(html),normalize(source));
});
test('malformed encoded addresses and unrelated scripts are not discarded',()=>{
 const html='<span class="__cf_email__" data-cfemail="zz">[email&#160;protected]</span><script src="/cdn-cgi/other.js"></script>';
 assert.equal(normalize(html),html);
});
test('Cloudflare links wrapping a plain email restore plain text without hiding address changes',()=>{
 const protectedText=email=>`Contact <a href="/cdn-cgi/l/email-protection" class="__cf_email__" data-cfemail="${encode(email,45)}">[email&#160;protected]</a>.`;
 assert.equal(normalize(protectedText(address)),`Contact ${address}.`);
 assert.notEqual(normalize(protectedText('changed@example.com')),`Contact ${address}.`);
});
