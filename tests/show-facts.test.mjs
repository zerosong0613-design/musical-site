import test from 'node:test';
import assert from 'node:assert/strict';
import {admissionAge} from '../src/show-facts.js';
test('공식 출생연도 기준이 확인된 공연만 명시한다',()=>{
 assert.match(admissionAge({id:'PF302744',age:'만 13세 이상'}),/2027년 공연: 2014년생 포함 이전 출생자/);
 assert.match(admissionAge({id:'PF302744'}),/2026년 공연: 2013년생 포함 이전 출생자/);
 assert.equal(admissionAge({id:'PFOTHER',age:'만 13세 이상'}),'만 13세 이상');
});

test('공식 관람 연도 및 학령 제한을 작품별로 표시한다',()=>{
 assert.match(admissionAge({id:'PF303673'}),/2027년 공연: 2017년생/);
 assert.match(admissionAge({id:'PF302842'}),/초등학생 이상.*2020년생/);
 assert.match(admissionAge({id:'PF303043'}),/미취학 아동·초등학생 관람 불가.*2014년생/);
 assert.match(admissionAge({id:'PF305499'}),/2027년 공연: 2014년생/);
});

test('2027년 새 공식 관람연령 안내를 공연별로 보강한다',()=>{
 assert.match(admissionAge({id:'PF302677'}),/2027년 공연: 2020년생/);
 assert.match(admissionAge({id:'PF305850'}),/2027년 공연: 2014년생/);
 assert.match(admissionAge({id:'PF308829'}),/중학생 이상.*2014년생/);
 assert.match(admissionAge({id:'PF296104'}),/2014년생.*초등학생 관람 불가/);
});
