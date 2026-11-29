import { describe, expect, it } from 'vitest';
import type { Lesson } from '../domain/model';
import { q } from '../domain/rational';
import { compileScene } from '../domain/simulation';
import { angle, coordinate, faceLandmarks, fitLandmarkCaption, measure, routeBounds, scaleTicks, spreadLabels, travellerLabelLeft } from './projection';

describe('scene projection', () => {
  it('frames both ends of a train throughout forward travel and reversal', () => {
    const lesson: Lesson = {
      id:'train', title:'Train', parameters:[],
      scene:{environment:'rail', unit:'m', period:'minute', extent:'10', duration:'4', landmarks:[], actors:[{
        id:'train',name:'Train',glyph:'train',color:'#396858', initial:'0',length:'7',
        stages:[
          {id:'out',start:{kind:'time',minutes:'0'},rate:'12'},
          {id:'back',start:{kind:'time',minutes:'2'},rate:'-12'},
        ],
      }]},
      question:{kind:'position',actorId:'train',minutes:'1'},
    };
    const simulation = compileScene(lesson);
    const {left,right} = routeBounds(lesson,simulation);
    expect(left.toString()).toBe('-7');
    expect(right.toString()).toBe('24');
    expect(coordinate(q(0),left,right,10,320)).toBe(80);
    expect(coordinate(q(12),left,right,10,320) - coordinate(q(5),left,right,10,320)).toBe(70);
  });

  it('wraps before converting to screen angles, including reverse motion', () => {
    expect(angle(q('-1/4'),q(1))).toBe(270);
    expect(angle(q('1e400').add('1/4'),q(1))).toBe(90);
    expect(coordinate(q('1e400').add(1),q('1e400'),q('1e400').add(2),40,80)).toBe(60);
  });

  it('keeps distinct labels at coincident coordinates and confines both edges', () => {
    const labels = spreadLabels([{id:'A',x:0,width:70},{id:'B',x:0,width:60},{id:'C',x:300,width:50}],300);
    expect(labels.map(l => [l.id,l.left,l.row])).toEqual([['A',3,0],['B',3,1],['C',247,0]]);
  });

  it('fits the name at a word boundary and keeps a known reading visible', () => {
    const name = 'Отметка на длинной лесной дороге у старого причала';
    expect(fitLandmarkCaption(name, '48 км', 28)).toBe('Отметка на длинной… · 48 км');
    expect(fitLandmarkCaption(name, 'x₀ м', 28)).toBe('Отметка на длинной… · x₀ м');
    expect(fitLandmarkCaption('Тренировка · встреча', undefined, 28)).toBe('Тренировка · встреча');
  });

  it('keeps close buildings apart at a route end and at a shared coordinate', () => {
    const marks = [0,1,10,10,19,20].map((at,i) => ({at:q(at), id:String(i)}));
    const directions = (input: typeof marks) => faceLandmarks(input, q(20)).map(mark => mark.direction);
    expect(directions(marks)).toEqual([-1,1,-1,1,-1,1]);
    expect(directions([...marks].reverse())).toEqual(directions(marks));
  });

  it('puts the actor card on a clear side and keeps it on screen near either end', () => {
    expect(travellerLabelLeft(225,0,38,52,860,[269])).toBe(135);
    expect(travellerLabelLeft(101,0,38,52,362,[117])).toBe(11);
    expect(travellerLabelLeft(35,0,38,52,362,[65])).toBe(73);
    expect(travellerLabelLeft(315,0,38,52,362,[295])).toBe(225);
  });

  it('fits a phone train label between its measured end and the next two station guides', () => {
    const stations = [35,152,158,315];
    expect(travellerLabelLeft(82,47,29,52,362,stations,6)).toBe(88);
    expect(travellerLabelLeft(82,47,29,52,362,[315],6)).toBe(111);
  });

  it('labels a thirty-six kilometre route in whole sixths and marks rounded readings', () => {
    expect(scaleTicks(q(0),q(36),720).map(n=>n.toString())).toEqual(['0','6','12','18','24','30','36']);
    expect(scaleTicks(q(0),q(36),270).map(n=>n.toString())).toEqual(['0','12','24','36']);
    expect(scaleTicks(q(-180),q(920),720).map(n=>n.toString())).toEqual(['-180','0','200','400','600','800','920']);
    expect(measure(q('9/2'))).toBe('4,5');
    expect(measure(q('1/3'))).toBe('≈0,33');
  });
});
