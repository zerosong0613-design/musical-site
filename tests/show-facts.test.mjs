import test from 'node:test';
import assert from 'node:assert/strict';
import {admissionAge} from '../src/show-facts.js';
test('식스에만 공식 연도별 입장 기준을 반영한다',()=>{
 assert.match(admissionAge({id:'PF302744',age:'만 13세 이상'}),/2027년 공연: 2014년생 포함 이전 출생자/);
 assert.match(admissionAge({id:'PF302744'}),/2026년 공연: 2013년생 포함 이전 출생자/);
 assert.equal(admissionAge({id:'PFOTHER',age:'만 13세 이상'}),'만 13세 이상');
});
