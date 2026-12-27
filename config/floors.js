// 제공받은 유스나루_3D안내도.html의 plan과 벽·문 계산식을 그대로 공유한다.
// 화면 및 관리 서버는 같은 도면 버전을 사용한다. 좌표나 출구 순서가 바뀌면 revision을 올린다.
(function (global) {
  'use strict';
  /* 평면도 좌표(원본 1920×1080 화면 기준). 방 r=[왼쪽,위,오른쪽,아래] 또는 p=[[x,y]...], 문=[중심x,중심y,길이,방향 h|v|d]. 비상구 exits=[문 중심x,y, 나가는 방향 dx,dy, 건물 밖이면 1, 표지를 옆으로 옮길 때 dx,dy] (안전대피도 기준) */
  const C = {
    edu: '#ffd977',
    free: '#8fdcc4',
    care: '#ffb0a2',
    media: '#c8b5f4',
    sport: '#8dd3f2',
    wood: '#efc588',
    office: '#b4c8ee',
    util: '#dfe3ea',
    tech: '#aeb5c2',
    gate: '#fff3e6',
    void: '#c9ced8',
    hall: '#f3f4f7',
  };
  const FLOORS = [
    {
      id: '3f',
      name: '3F',
      note: '체육관 · 휴게실',
      slab: [
        [118, 78.6],
        [1802, 78.6],
        [1802, 1001.4],
        [118, 1001.4],
      ],
      rooms: [
        {
          n: '체육관',
          c: 'wood',
          p: [
            [737, 78.6],
            [1802, 78.6],
            [1802, 1001.4],
            [537, 1001.4],
            [537, 360.6],
            [737, 360.6],
          ],
          at: [1220, 540],
          fs: 40,
        },
        { n: '계단', c: 'util', ic: ['stair'], r: [118, 78.6, 537, 291], at: [300, 185] },
        { n: 'EV', c: 'util', ic: ['ev'], r: [118, 291, 417.5, 525] },
        { n: '화장실(남)', c: 'util', ic: ['man'], r: [118, 525, 256, 703] },
        { n: '화장실(여)', c: 'util', ic: ['woman'], r: [118, 823, 256, 1001.4] },
        {
          n: '장애인 화장실(남)',
          c: 'util',
          ic: ['wheel', 'man'],
          r: [256, 823, 395, 1001.4],
          l: ['장애인', '화장실(남)'],
        },
        { n: 'EPS', c: 'tech', r: [395, 823, 537, 1001.4] },
        { n: '여자 휴게실', c: 'free', r: [537, 78.6, 737, 173.7] },
        { n: '기자재 창고', c: 'tech', r: [537, 173.7, 737, 270.5] },
        { n: '남자 휴게실', c: 'free', r: [537, 270.5, 737, 360.6] },
        { n: '창고 - 도구보관함', c: 'tech', r: [1679.6, 198.3, 1769.7, 922.6], l: ['창고', '도구', '보관함'], fs: 24 },
        { n: '사물함', c: 'tech', r: [544, 878, 654, 988.5], nowall: 1, fs: 22, lift: 46 },
      ],
      walls: [
        [118, 78.6, 118, 1001.4],
        [118, 1001.4, 1802, 1001.4],
        [1802, 78.6, 1802, 1001.4],
        [737, 78.6, 1802, 78.6],
        [537, 78.6, 537, 1001.4],
      ],
      open: [],
      doors: [
        [537, 408, 80, 'v'],
        [537, 508, 80, 'v'],
        [187, 703, 80, 'h'],
        [187, 823, 80, 'h'],
        [325.5, 823, 80, 'h'],
        [477.2, 291, 80, 'h'],
        [1679.6, 254.6, 80, 'v'],
        [1679.6, 861.9, 80, 'v'],
        [737, 315.6, 80, 'v'],
        [737, 222, 80, 'v'],
        [737, 126, 80, 'v'],
        [417.5, 405, 80, 'v'],
      ],
      exits: [[477.2, 291, 0, -1, 0]],
      props: [['stairs', 365, 100, 517, 262, 'x'], ['court'], ['lockers', 544, 878, 654, 988.5]],
    },
    {
      id: '2f',
      name: '2F',
      note: '열린공연 나루 · 스튜디오 · 방송나루',
      slab: [
        [130.5, 91],
        [1789.5, 91],
        [1789.5, 1001.5],
        [130.5, 1001.5],
      ],
      rooms: [
        { n: '계단', c: 'util', ic: ['stair'], r: [130.5, 91, 537.5, 300], at: [290, 195] },
        { n: 'EV', c: 'util', ic: ['ev'], r: [130.5, 300, 426, 519.5] },
        { n: '화장실(남)', c: 'util', ic: ['man'], r: [130.5, 519.5, 287, 727.5] },
        { n: '화장실(여)', c: 'util', ic: ['woman'], r: [130.5, 793, 287, 1001.5] },
        {
          n: '장애인 화장실(남)',
          c: 'util',
          ic: ['wheel', 'man'],
          r: [287, 793, 479.5, 1001.5],
          l: ['장애인', '화장실(남)'],
        },
        { n: 'EPS', c: 'tech', r: [479.5, 793, 604.5, 1001.5] },
        { n: '공조실', c: 'tech', r: [537.5, 91, 799, 242] },
        { n: '스튜디오 M / 스튜디오 H', c: 'media', r: [909, 91, 1351, 243.5], l: ['스튜디오 M', '스튜디오 H'] },
        { n: '조정실', c: 'media', r: [1423.5, 91, 1563, 191.5] },
        { n: '준비실(분장실)', c: 'media', r: [1563, 91, 1789.5, 191.5], l: ['준비실', '(분장실)'] },
        { n: '열린공연 나루', c: 'media', r: [1423.5, 191.5, 1677.5, 886], l: ['열린공연', '나루'], fs: 32 },
        { n: '무대', c: 'media', r: [1677.5, 191.5, 1789.5, 886], lift: 14 },
        { n: '비상구', c: 'gate', r: [1423.5, 886, 1538, 1001.5] },
        { n: '다힘실', c: 'edu', r: [1538, 886, 1789.5, 1001.5] },
        { n: '상담실(미디어나루)', c: 'care', r: [770, 793, 1006.5, 1001.5], l: ['상담실', '(미디어나루)'] },
        {
          n: '조정실(영상편집실)',
          c: 'media',
          r: [1006.5, 793, 1163.5, 1001.5],
          l: ['조정실', '(영상편집실)'],
          fs: 22,
        },
        { n: '방송나루', c: 'media', r: [1163.5, 793, 1423.5, 1001.5] },
      ],
      walls: [
        [130.5, 91, 1789.5, 91],
        [130.5, 91, 130.5, 1001.5],
        [130.5, 1001.5, 1789.5, 1001.5],
        [1789.5, 91, 1789.5, 1001.5],
        [975.5, 91, 975.5, 243.5],
        [1285, 91, 1285, 243.5],
      ],
      open: [['v', 1677.5, 196, 882]],
      doors: [
        [1423.5, 475.3, 79, 'v'],
        [1423.5, 599.5, 79, 'v'],
        [1490.4, 191.5, 79, 'h'],
        [1617.5, 191.5, 79, 'h'],
        [1733.5, 191.5, 79, 'h'],
        [1735.3, 886, 79, 'h'],
        [1604.3, 886, 79, 'h'],
        [1478.7, 886, 79, 'h'],
        [1478.7, 1001.5, 79, 'h'],
        [835.8, 793, 79, 'h'],
        [688.2, 1001.5, 79, 'h'],
        [384.7, 793, 79, 'h'],
        [208.8, 793, 79, 'h'],
        [208.8, 727.5, 79, 'h'],
        [482.4, 300, 79, 'h'],
        [1130, 243.5, 79, 'h'],
        [1285, 203, 79, 'v'],
        [975.5, 202, 79, 'v'],
        [668.2, 242, 79, 'h'],
        [1084.7, 793, 79, 'h'],
        [1222, 793, 79, 'h'],
        [426, 409.5, 79, 'v'],
      ],
      texts: [
        ['바람길 가는길', 688, 900],
        ['바람길', 790, 1070, 1],
        ['바람길', 1580, 1070, 1],
      ],
      exits: [
        [482.4, 300, 0, -1, 0],
        [688.2, 1001.5, 0, 1, 1],
        [1478.7, 1001.5, 0, 1, 1],
      ],
      props: [['stairs', 365, 112, 517, 265, 'x'], ['theater']],
    },
    {
      id: '1f',
      name: '1F',
      note: '청소년자유공간 · 활동실 · 사무실',
      slab: [
        [874, 185],
        [1012.3, 143],
        [1153, 104],
        [1446, 45.5],
        [1511, 190.5],
        [1511, 378],
        [1654, 378],
        [1654, 1028.7],
        [259.5, 1028.7],
        [259.5, 558],
        [919.5, 558],
        [919.5, 302.5],
      ],
      rooms: [
        {
          n: '사무실',
          c: 'office',
          r: [259.5, 558, 468, 1028.7],
          at: [363.6, 655],
          fs: 32,
          sub: [
            '청소년종합지원팀',
            '특화사업팀',
            '운영지원팀',
            '행복동행학교',
            '평생교육팀',
            '방과후아카데미',
            '관장실',
          ],
        },
        { n: '창의나루', c: 'edu', r: [468, 558, 592, 759.5], l: ['창의', '나루'] },
        { n: '생각나루', c: 'edu', r: [592, 558, 691, 759.5], l: ['생각', '나루'] },
        { n: '상상나루', c: 'edu', r: [691, 558, 840, 759.5], l: ['상상', '나루'] },
        { n: '세미나실', c: 'edu', r: [840, 558, 961, 759.5], l: ['세미', '나실'] },
        { n: '안내데스크', c: 'gate', r: [961, 558, 1031, 759.5], l: ['안내', '데스크'], fs: 22 },
        { n: '나루지기실', c: 'free', r: [468, 833.5, 555, 1028.7], l: ['나루', '지기실'], fs: 24 },
        { n: '사랑나루', c: 'edu', r: [555, 833.5, 671.5, 1028.7], l: ['사랑', '나루'] },
        { n: '키움나루', c: 'edu', r: [671.5, 833.5, 763, 1028.7], l: ['키움', '나루'] },
        {
          n: '청소년자유공간(콤마)',
          c: 'free',
          r: [763, 833.5, 1031, 1028.7],
          l: ['청소년자유공간', '(콤마)'],
          fs: 30,
        },
        { n: '후문', c: 'gate', r: [1031, 939, 1133, 1028.7] },
        { n: '멀티미디어실', c: 'media', r: [1133, 846, 1363.5, 1028.7] },
        { n: 'I WILL 사무실', c: 'office', r: [1363.5, 908, 1654, 1028.7] },
        { n: '집단상담실', c: 'care', r: [1497, 558, 1654, 663] },
        { n: '표현예술치료실', c: 'care', r: [1497, 663, 1654, 769], l: ['표현예술', '치료실'] },
        { n: '전화상담실', c: 'care', r: [1497, 769, 1654, 875] },
        { n: '장애인 화장실(여)', c: 'util', ic: ['wheel', 'woman'], r: [1146.5, 558, 1254, 648.5], l: [] },
        { n: '화장실(여)', c: 'util', ic: ['woman'], r: [1254, 558, 1360.5, 737] },
        { n: 'EV', c: 'util', ic: ['ev'], r: [1178, 677, 1254, 737], l: [] },
        { n: '계단', c: 'util', ic: ['stair'], r: [1124.5, 737, 1360.5, 807], l: [], at: [1165, 774] },
        { n: '정문', c: 'gate', r: [919.5, 375.5, 1031, 558], fs: 32 },
        { n: '방과후아카데미', c: 'edu', r: [919.5, 302.5, 1153, 375.5] },
        {
          n: '신나루',
          c: 'edu',
          p: [
            [919.5, 302.5],
            [874, 185],
            [1012.3, 143],
            [1012.3, 302.5],
          ],
          at: [952, 232],
        },
        {
          n: '빛나루',
          c: 'edu',
          p: [
            [1012.3, 143],
            [1153, 104],
            [1153, 302.5],
            [1012.3, 302.5],
          ],
          at: [1083, 218],
        },
        {
          n: '링키실',
          c: 'edu',
          p: [
            [1153, 104],
            [1446, 45.5],
            [1511, 190.5],
            [1153, 190.5],
          ],
          at: [1345, 130],
        },
        { n: '행복나루', c: 'edu', r: [1329, 190.5, 1511, 280] },
        { n: '동행나루', c: 'edu', r: [1329, 280, 1511, 378] },
      ],
      walls: [
        [1031, 558, 1146.5, 558],
        [1360.5, 558, 1497, 558],
        [1511, 378, 1654, 378],
        [1654, 378, 1654, 1028.7],
      ],
      open: [],
      doors: [
        [1198, 190.5, 50, 'h'],
        [919.5, 467, 84, 'v'],
        [1031, 467, 84, 'v'],
        [1031, 882, 84, 'v'],
        [1082, 939, 50, 'h'],
        [1082, 1028.7, 50, 'h'],
        [1423.6, 908, 84, 'h'],
        [1152.3, 737, 40, 'h'],
        [1254, 662.7, 24, 'v'],
        [1223, 648.5, 40, 'h'],
        [1089.6, 558, 40, 'h'],
        [765.9, 759.5, 84, 'h'],
        [900.4, 759.5, 84, 'h'],
        [511.2, 833.5, 40, 'h'],
        [530, 759.5, 40, 'h'],
        [642, 759.5, 40, 'h'],
        [1089.6, 375.5, 84, 'h'],
        [1329, 244.4, 30, 'v'],
        [1192, 846, 84, 'h'],
        [1329, 335, 30, 'v'],
        [961.8, 302.5, 84, 'h'],
        [1094.2, 302.5, 84, 'h'],
        [1497, 610, 40, 'v'],
        [1497, 721, 40, 'v'],
        [1497, 822, 40, 'v'],
        [613.3, 833.5, 40, 'h'],
        [717.4, 833.5, 40, 'h'],
        [1654, 430, 56, 'v'],
      ],
      exits: [
        [1082, 1028.7, 0, 1, 1],
        [919.5, 467, -1, 0, 1],
        [1654, 430, 1, 0, 1],
        [1152.3, 737, 0, 1, 0, -66, -52],
      ],
      props: [['stairs', 1200, 743, 1352, 801, 'x']],
    },
    {
      id: 'b1',
      name: 'B1',
      note: '수영장 입구 · 건강나루 · 피아노나루',
      slab: [
        [565, 204],
        [865.5, 204],
        [865.5, 72.8],
        [1751.5, 72.8],
        [1751.5, 659.5],
        [1206.4, 659.5],
        [1206.4, 912.6],
        [873.9, 936.5],
        [269.7, 976.2],
        [204.6, 766.8],
        [112.7, 649],
        [112.7, 435.5],
        [565, 435.5],
      ],
      rooms: [
        {
          n: '수영장',
          c: 'sport',
          p: [
            [865.5, 72.8],
            [1751.5, 72.8],
            [1751.5, 266],
            [1667, 266],
            [1667, 439.5],
            [865.5, 439.5],
          ],
          at: [1316, 264],
          fs: 38,
        },
        { n: '계단', c: 'util', ic: ['stair'], r: [565, 204, 865.5, 258.5], l: [], at: [600, 232] },
        { n: '화장실(여)', c: 'util', ic: ['woman'], r: [565, 258.5, 729.5, 333], l: [], at: [632, 296] },
        { n: 'EV', c: 'util', ic: ['ev'], r: [729.5, 258.5, 803, 333], l: [] },
        {
          n: '화장실(남)',
          c: 'util',
          ic: ['man'],
          p: [
            [565, 333],
            [669.7, 333],
            [669.7, 391],
            [729.5, 391],
            [729.5, 435.5],
            [565, 435.5],
          ],
          l: [],
          at: [617, 384],
        },
        { n: 'EPS', c: 'tech', r: [729.5, 391, 803, 435.5], fs: 18 },
        { n: '건강나루', c: 'sport', r: [112.7, 435.5, 565, 649], fs: 34 },
        { n: '소리나루', c: 'media', r: [565, 435.5, 803, 649], fs: 32 },
        {
          n: '피아노나루',
          c: 'media',
          p: [
            [274.6, 718.5],
            [550.9, 718.5],
            [550.9, 753.9],
            [873.9, 753.9],
            [873.9, 936.5],
            [269.7, 976.2],
            [204.6, 766.8],
          ],
          at: [540, 850],
          fs: 34,
        },
        { n: '', c: 'hall', r: [865.5, 439.5, 1077, 659.5] },
        { n: '생활체육팀 사무실', c: 'office', r: [1077, 439.5, 1268, 589], l: ['생활체육팀', '사무실'] },
        { n: '수영장 입구', c: 'gate', r: [1077, 589, 1268, 659.5], fs: 22 },
        { n: '계단', c: 'util', ic: ['stair'], r: [1268, 439.5, 1384.5, 659.5], l: [], at: [1303, 520] },
        { n: '계단', c: 'util', ic: ['stair'], r: [1667, 266, 1751.5, 439.5], l: [], at: [1709, 300] },
        { n: '탈의실(여)', c: 'sport', r: [1384.5, 439.5, 1566, 659.5] },
        { n: '샤워실(여)', c: 'sport', r: [1566, 439.5, 1751.5, 659.5] },
      ],
      walls: [
        [1340.3, 495, 1340.3, 567.7],
        [1340.3, 567.7, 1384.5, 567.7],
        [112.7, 649, 204.6, 766.8],
        [1206.4, 659.5, 1206.4, 912.6],
        [1206.4, 912.6, 873.9, 936.5],
        [1067.4, 923, 1063, 866.3],
        [919.2, 933, 914.8, 875.9],
        [1206.4, 659.5, 1384.5, 659.5],
      ],
      open: [
        ['h', 659.5, 865.5, 1077],
        ['h', 659.5, 1151.5, 1206.4],
        ['v', 1268, 589, 659.5],
      ],
      doors: [
        [499, 649, 120, 'h'],
        [597.3, 649, 61, 'h'],
        [798.7, 753.9, 81, 'h'],
        [1077, 624.4, 45, 'v'],
        [1077, 468.1, 45, 'v'],
        [1114.6, 589, 45, 'h'],
        [834, 258.5, 28, 'h'],
        [1709.3, 439.5, 55, 'h'],
        [1384.5, 634.7, 45, 'v'],
        [696.9, 333, 28, 'h'],
        [669.7, 362, 28, 'v'],
        [997.1, 927.6, 81, 'd'],
        [158.6, 707.9, 72, 'd'],
      ],
      exits: [
        [834, 258.5, 0, -1, 0],
        [997.1, 927.6, 0.072, 0.997, 1],
        [158.6, 707.9, -0.788, 0.615, 1],
      ],
      texts: [
        ['썬큰광장 가는길', 1000, 800],
        ['썬큰광장', 1105, 985, 1],
      ],
      props: [
        ['pool', 967, 137, 1666, 391, 4],
        ['stairs', 630, 212, 800, 250, 'x'],
        ['stairs', 1346, 445, 1379, 560, 'z'],
        ['stairs', 1676, 325, 1742, 430, 'z'],
      ],
    },
    {
      id: 'b2',
      name: 'B2',
      note: '수영장 · 탈의실 · 공조실',
      slab: [
        [176, 79.5],
        [1819.6, 79.5],
        [1819.6, 999.2],
        [105.3, 999.2],
        [105.3, 788],
        [298.4, 788],
        [298.4, 696.5],
        [176, 696.5],
      ],
      rooms: [
        { n: '수영장', c: 'sport', r: [599, 79.5, 1819.6, 700.5], fs: 44 },
        { n: '수영장(유아)', c: 'sport', r: [599, 700.5, 1062, 999.2], fs: 32, at: [830, 850] },
        { n: '', c: 'void', r: [176, 79.5, 599, 412] },
        { n: '계단', c: 'util', ic: ['stair'], r: [176, 412, 599, 497], l: [], at: [230, 455] },
        { n: '장애인용 화장실', c: 'util', ic: ['wheel'], r: [176, 497, 302.5, 592], l: [] },
        { n: '', c: 'void', r: [302.5, 497, 402.5, 592] },
        { n: 'EV', c: 'util', ic: ['ev'], r: [402.5, 497, 501, 592], l: [] },
        { n: '보조 탈의실', c: 'sport', r: [298.4, 656.5, 599, 788] },
        { n: '공조실', c: 'tech', r: [105.3, 788, 599, 999.2], fs: 32 },
        {
          n: '체온유지실',
          c: 'care',
          p: [
            [1062, 700.5],
            [1228.5, 700.5],
            [1228.5, 796.5],
            [1138, 796.5],
            [1138, 870],
            [1062, 870],
          ],
          at: [1146, 752],
          fs: 24,
        },
        {
          n: '계단',
          c: 'util',
          ic: ['stair'],
          p: [
            [1138, 796.5],
            [1228.5, 796.5],
            [1228.5, 999.2],
            [1062, 999.2],
            [1062, 870],
            [1138, 870],
          ],
          l: [],
          at: [1100, 935],
        },
        { n: '의무실', c: 'care', r: [1228.5, 700.5, 1324.5, 796.5], fs: 24 },
        { n: '강사실', c: 'office', r: [1324.5, 700.5, 1421, 796.5], fs: 24 },
        {
          n: '탈의실(남)',
          c: 'sport',
          p: [
            [1228.5, 796.5],
            [1421, 796.5],
            [1421, 700.5],
            [1542.2, 700.5],
            [1542.2, 999.2],
            [1228.5, 999.2],
          ],
          at: [1420, 895],
        },
        { n: '화장실', c: 'util', ic: ['man'], r: [1542.2, 700.5, 1638.2, 796.5], l: [] },
        {
          n: '샤워실(남)',
          c: 'sport',
          p: [
            [1638.2, 700.5],
            [1819.6, 700.5],
            [1819.6, 999.2],
            [1542.2, 999.2],
            [1542.2, 796.5],
            [1638.2, 796.5],
          ],
          at: [1690, 895],
        },
      ],
      walls: [
        [176, 592, 176, 696.5],
        [176, 696.5, 298.4, 696.5],
        [1294.9, 894, 1294.9, 999.2],
      ],
      open: [['h', 700.5, 599, 1062]],
      doors: [
        [1298.9, 700.5, 41, 'h'],
        [1349.6, 700.5, 41, 'h'],
        [544, 656.5, 71, 'h'],
        [599, 737.5, 56, 'v'],
        [1228.5, 955.4, 52, 'v'],
        [1768, 700.5, 94, 'h'],
        [1638.2, 767.2, 41, 'v'],
        [501, 544.8, 56, 'v'],
        [549.7, 497, 56, 'h'],
        [352, 592, 56, 'h'],
        [210.2, 592, 56, 'h'],
        [235.2, 696.5, 52, 'h'],
        [1062, 969.2, 53, 'v'],
        [1062, 828.4, 43, 'v'],
        [1542.2, 942.4, 78, 'v'],
      ],
      texts: [['주차장', 52, 745, 1]],
      exits: [[599, 737.5, -1, 0, 0]],
      props: [
        ['pool', 700, 170, 1720, 610, 5],
        ['kidpool'],
        ['cross', 176, 79.5, 599, 412],
        ['stairs', 290, 420, 500, 489, 'x'],
        ['stairs', 1146, 804, 1221, 925, 'z'],
      ],
    },
  ];
  const WT = 7;
  const pts = (r) =>
    r.p || [
      [r.r[0], r.r[1]],
      [r.r[2], r.r[1]],
      [r.r[2], r.r[3]],
      [r.r[0], r.r[3]],
    ];
  const mid = (r) => {
    if (r.at) return r.at;
    const p = pts(r);
    return [
      (Math.min(...p.map((q) => q[0])) + Math.max(...p.map((q) => q[0]))) / 2,
      (Math.min(...p.map((q) => q[1])) + Math.max(...p.map((q) => q[1]))) / 2,
    ];
  };
  const inside = (x, y, p) => {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = p[i],
        [d, e] = p[j];
      if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) c = !c;
    }
    return c;
  };

  /* ---------- 벽: 방 테두리 + 추가 벽을 합치고, 열린 구간과 문 자리를 뺀다 ---------- */
  function wallsOf(f) {
    const h = new Map(),
      v = new Map(),
      d = [];
    const add = (x1, y1, x2, y2) => {
      if (Math.abs(y1 - y2) < 0.6) {
        const k = y1;
        let a = h.get(k) || [];
        a.push([Math.min(x1, x2), Math.max(x1, x2)]);
        h.set(k, a);
      } else if (Math.abs(x1 - x2) < 0.6) {
        const k = x1;
        let a = v.get(k) || [];
        a.push([Math.min(y1, y2), Math.max(y1, y2)]);
        v.set(k, a);
      } else if (
        !d.some(
          (s) =>
            (s[0] === x1 && s[1] === y1 && s[2] === x2 && s[3] === y2) ||
            (s[0] === x2 && s[1] === y2 && s[2] === x1 && s[3] === y1),
        )
      )
        d.push([x1, y1, x2, y2]);
    };
    for (const r of f.rooms) {
      if (r.nowall) continue;
      const p = pts(r);
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length];
        add(a[0], a[1], b[0], b[1]);
      });
    }
    f.walls.forEach((w) => add(...w));
    const union = (a) => {
      a.sort((p, q) => p[0] - q[0]);
      const o = [];
      for (const s of a) {
        const l = o[o.length - 1];
        if (l && s[0] <= l[1] + 0.6) l[1] = Math.max(l[1], s[1]);
        else o.push([...s]);
      }
      return o;
    };
    const cut = (a, s, e) =>
      a.flatMap((i) =>
        e <= i[0] || s >= i[1]
          ? [i]
          : [
              [i[0], Math.max(i[0], s), i[2], 1],
              [Math.min(i[1], e), i[1], 1, i[3]],
            ].filter((q) => q[1] - q[0] > 0.5),
      );
    const out = [],
      doors = [],
      miss = [];
    const lines = [
      ...[...h].map(([k, a]) => ({ o: 'h', k, a: union(a) })),
      ...[...v].map(([k, a]) => ({ o: 'v', k, a: union(a) })),
    ];
    for (const [o, k, s, e] of f.open)
      for (const l of lines) if (l.o === o && Math.abs(l.k - k) < 1) l.a = cut(l.a, s, e);
    for (const [x, y, len, o] of f.doors) {
      if (o === 'd') {
        let best = d
          .map((s, i) => {
            const L = Math.hypot(s[2] - s[0], s[3] - s[1]),
              ux = (s[2] - s[0]) / L,
              uy = (s[3] - s[1]) / L,
              t = (x - s[0]) * ux + (y - s[1]) * uy;
            return { i, L, ux, uy, t, e: Math.abs((x - s[0]) * uy - (y - s[1]) * ux) + (t < 0 || t > L ? 999 : 0) };
          })
          .sort((a, b) => a.e - b.e)[0];
        const s = d.splice(best.i, 1)[0],
          p = (t) => [s[0] + best.ux * t, s[1] + best.uy * t];
        d.push([s[0], s[1], ...p(best.t - len / 2), 0, 1], [...p(best.t + len / 2), s[2], s[3], 1, 0]);
        doors.push({ a: p(best.t - len / 2), b: p(best.t + len / 2) });
        if (best.e > 4) miss.push([x, y]);
        continue;
      }
      const q = o === 'h' ? x : y,
        k = o === 'h' ? y : x,
        l = lines
          .filter((l) => l.o === o && Math.abs(l.k - k) < 3 && l.a.some((i) => i[0] <= q && i[1] >= q))
          .sort((a, b) => Math.abs(a.k - k) - Math.abs(b.k - k))[0];
      if (!l) {
        miss.push([x, y]);
        continue;
      }
      l.a = cut(l.a, q - len / 2, q + len / 2);
      doors.push(
        o === 'h' ? { a: [q - len / 2, l.k], b: [q + len / 2, l.k] } : { a: [l.k, q - len / 2], b: [l.k, q + len / 2] },
      );
    }
    for (const l of lines)
      for (const i of l.a) {
        const s = i[0] - (i[2] ? 0 : WT / 2),
          e = i[1] + (i[3] ? 0 : WT / 2);
        out.push(l.o === 'h' ? [s, l.k, e, l.k] : [l.k, s, l.k, e]);
      }
    return { seg: [...out, ...d], doors, miss };
  }

  const names = { B2: '수영장', B1: '생활체육', '1F': '로비 · 콤마', '2F': '공연 · 방송', '3F': '체육관' };
  const revision = 2;
  // 원본 도면 순서로 붙인 공간 ID. 목록 정렬이나 이름 변경과 무관하게 사진을 연결한다.
  const photos = {
    'v2-B2-0': 'assets/room-pool.jpg',
    'v2-B2-1': 'assets/room-smallpool.jpg',
    'v2-B1-0': 'assets/room-swimming.jpg',
    'v2-B1-6': 'assets/room-health.jpg',
    'v2-B1-7': 'assets/room-sound.jpg',
    'v2-B1-8': 'assets/room-piano.jpg',
    'v2-1F-5': 'assets/room-desk.jpg',
    'v2-1F-6': 'assets/room-naroojigi.jpg',
    'v2-1F-9': 'assets/room-comma.jpg',
    'v2-1F-11': 'assets/room-media.jpg',
    'v2-1F-21': 'assets/room-academy.jpg',
    'v2-2F-7': 'assets/room-studio.jpg',
    'v2-2F-9': 'assets/room-dressing.jpg',
    'v2-2F-10': 'assets/room-auditorium.jpg',
    'v2-2F-11': 'assets/room-stage.jpg',
    'v2-2F-14': 'assets/room-counseling.jpg',
    'v2-2F-16': 'assets/room-broadcast.jpg',
    'v2-3F-0': 'assets/room-gym.jpg',
  };
  const roomPaint = (raw) => raw.n === 'EPS' ? '#868686' : C[raw.c];

  const floors = FLOORS.slice()
    .reverse()
    .map((raw) => {
      const id = raw.name;
      const xs = raw.slab.map((p) => p[0]),
        ys = raw.slab.map((p) => p[1]);
      const x = Math.min(...xs),
        y = Math.min(...ys);
      const rooms = raw.rooms
        .filter((r) => r.n)
        .map((r, index) => {
          const photoKey = 'v' + revision + '-' + id + '-' + index;
          const points = pts(r),
            xs = points.map((p) => p[0]),
            ys = points.map((p) => p[1]);
          const label = r.n === 'EV' ? 'EV' : r.l?.length ? r.l.join('|') : r.n;
          return {
            raw: r,
            restricted: r.n === 'EPS',
            photoKey,
            photo: photos[photoKey] || '',
            name: r.n === 'EV' ? '엘리베이터' : r.n,
            label,
            outline: points.join(' '),
            w: Math.max(...xs) - Math.min(...xs),
            height: Math.max(...ys) - Math.min(...ys),
          };
        });
      return {
        raw,
        id,
        rooms,
        name: names[id],
        path: raw.slab.join(' '),
        walls: wallsOf(raw),
        box: [x - 50, y - 50, Math.max(...xs) - x + 100, Math.max(...ys) - y + 100],
        exits: raw.exits.map((e) => e.slice(0, 2)),
      };
    });
  global.YOUTH_FLOORS = floors;
  const svg = (tag, props, text) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(props).forEach(([k, v]) => node.setAttribute(k, v));
    if (text) node.textContent = text;
    return node;
  };

  const center = (r) => mid(r.raw);
  function plan(f, selected, choose, zoom) {
    const [x, y, w, height] = f.box;
    const [cx, cy] = selected ? center(selected) : [x + w / 2, y + height / 2];
    const bound = (m, start, size) => Math.min(start + size / 2, Math.max(start, m - size / 4));
    const box = zoom ? [bound(cx, x, w), bound(cy, y, height), w / 2, height / 2] : f.box;
    const root = svg('svg', { viewBox: box.join(' '), class: 'fg-map', role: 'group', 'aria-label': f.id + ' 배치도' });
    const guide = svg('g', { class: 'fg-plane' });
    root.append(guide);
    guide.append(svg('polygon', { points: f.path, class: 'fg-base' }));

    for (const [n, tx, ty, out] of f.raw.texts || [])
      if (!out) guide.append(svg('text', { x: tx, y: ty, class: 'fg-note' }, n));
    for (const r of f.rooms) {
      const active = r === selected;
      const g = svg('g', r.restricted ? { class:'fg-room fg-restricted', 'aria-label':'EPS 설비실' } : {
        role: 'button',
        tabindex: 0,
        'aria-label': r.name,
        'aria-pressed': active,
        class: 'fg-room',
      });
      g.style.setProperty('--floor-color', roomPaint(r.raw));
      const [mx, my] = center(r);
      g.append(svg('polygon', { points: r.outline, class: 'fg-shape' }));
      if (r.name === '수영장') {
        for (const [type, x1, y1, x2, y2, n] of f.raw.props)
          if (type === 'pool') {
            g.append(svg('rect', { class: 'fg-pool', x: x1, y: y1, width: x2 - x1, height: y2 - y1 }));
            for (let j = 1; j < n; j++)
              g.append(svg('path', { class: 'fg-stripe', d: 'M' + x1 + ' ' + (y1 + (j * (y2 - y1)) / n) + 'H' + x2 }));
          }
      }
      if (r.name === '체육관') {
        g.append(
          svg('path', {
            class: 'fg-stripe',
            d: 'M790 310H1650V770H790Z M1220 310V770 M790 465H968V615H790 M1650 465H1472V615H1650',
          }),
        );
        g.append(svg('circle', { class: 'fg-stripe', cx: 1220, cy: 540, r: 55 }));
      }
      const compact = {
        '장애인 화장실(여)': '♿ 여',
        '장애인 화장실(남)': '♿ 남',
        '화장실(남)': '남',
        '화장실(여)': '여',
      };
      const lines = (compact[r.name] || r.label).split('|');
      const size = Math.min(
        w / (r.raw.fs >= 32 ? 34 : 45),
        r.height / (1.48 * lines.length),
        (r.w - 8) / Math.max(...lines.map((l) => l.length)),
      );
      lines.forEach((line, i) =>
        g.append(
          svg(
            'text',
            { x: mx, y: my + (i - (lines.length - 1) / 2) * size * 1.23, 'font-size': size, class: 'fg-label' },
            line,
          ),
        ),
      );
      if (r.restricted) {
        guide.append(g);
        continue;
      }
      g.addEventListener('click', () => choose(r));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          choose(r);
        }
      });
      guide.append(g);
    }
    const structure = svg('g', { class: 'fg-structure', 'aria-hidden': 'true' });
    for (const [x1, y1, x2, y2] of f.walls.seg) structure.append(svg('line', { x1, y1, x2, y2 }));
    for (const { a, b } of f.walls.doors) {
      const exit = f.exits.some(([x, y]) => Math.hypot(x - (a[0] + b[0]) / 2, y - (a[1] + b[1]) / 2) < 8);
      structure.append(svg('line', { class: exit ? 'exit' : 'door', x1: a[0], y1: a[1], x2: b[0], y2: b[1] }));
    }
    guide.append(structure);
    return root;
  }
  // 안내데스크와 EV 사이. 원본 순서는 후문, 정문, 동쪽 외부 출구, 계단 입구.
  const defaults = () => ({
    revision,
    floor: '1F',
    point: [1090, 670],
    // 도면상 로비 문과 전실을 통과하는 검토용 경유점. 현장 확인 상태는 별도 저장한다.
    routes: [
      {
        via: [
          [1090, 796],
          [1082, 833],
          [1082, 939],
        ],
      },
      {
        via: [
          [1090, 558],
          [1090, 467],
          [1031, 467],
        ],
      },
      {
        via: [
          [1090, 558],
          [1090, 467],
          [1090, 430],
          [1430, 430],
        ],
      },
      {
        via: [
          [1090, 693],
          [1152, 693],
        ],
      },
    ],
  });
  const validPoint = (p, f) =>
    Array.isArray(p) && p.length === 2 && p.every(Number.isInteger) && inside(...p, f.raw.slab);
  function settings(value) {
    const f = floors.find((f) => f.id === value?.floor);
    return f &&
      value.revision === revision &&
      validPoint(value.point, f) &&
      Array.isArray(value.routes) &&
      value.routes.length === f.exits.length &&
      value.routes.every((r) => Array.isArray(r?.via) && r.via.length <= 40 && r.via.every((p) => validPoint(p, f)))
      ? value
      : { ...defaults(), shared: value?.shared };
  }
  function clearPath(f, here, index) {
    const route = here.routes[index];
    if (
      !route ||
      !Array.isArray(route.via) ||
      route.via.length > 40 ||
      !route.via.every((p) => validPoint(p, f)) ||
      !f.exits[index] ||
      !validPoint(here.point, f)
    )
      return false;
    const points = [here.point, ...route.via, f.exits[index]];
    // 마지막 구간은 출구 뒤편에서 역주행하거나 문을 옆으로 스치지 않도록 한다.
    const [gx, gy, dx, dy] = f.raw.exits[index];
    const [ax, ay] = points.at(-2);
    if ((gx - ax) * dx + (gy - ay) * dy < 0.9 * Math.hypot(gx - ax, gy - ay)) return false;
    return points.slice(1).every((point, i) => walkable(f, points[i], point));
  }
  // 일반 길찾기와 비상구 검증에서 동일한 벽 교차 및 건물 내부 판정을 사용한다.
  function walkable(f, a, b) {
    const side = ([a, b], [c, d], [x, y]) => (c - a) * (y - b) - (d - b) * (x - a);
    const between = (a, b, p) =>
      p[0] >= Math.min(a[0], b[0]) &&
      p[0] <= Math.max(a[0], b[0]) &&
      p[1] >= Math.min(a[1], b[1]) &&
      p[1] <= Math.max(a[1], b[1]);
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1) return false;
    // 외벽의 열린 문을 통과해 건물 밖으로 돌아가는 지름길도 차단한다.
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 6);
    for (let j = 1; j < n; j++) {
      if (!inside(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, f.raw.slab)) return false;
    }
    for (const [x, y, u, v] of f.walls.seg) {
      const c = [x, y],
        d = [u, v];
      const s = side(a, b, c),
        t = side(a, b, d),
        h = side(c, d, a),
        k = side(c, d, b);
      if (
        (s * t < 0 && h * k < 0) ||
        (!s && between(a, b, c)) ||
        (!t && between(a, b, d)) ||
        (!h && between(c, d, a)) ||
        (!k && between(c, d, b))
      )
        return false;
    }
    return true;
  }
  function confirmed(f, here, index) {
    return f.id === here.floor && here.routes[index]?.verified === true && clearPath(f, here, index);
  }
  // 도면에 출구 방향을 임의로 그리지 않도록 출입문 픽토그램을 공용으로 사용한다.
  function exitIcon() {
    const icon = svg('g', {
      'aria-hidden': true,
      fill: 'none',
      stroke: 'white',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
    icon.append(
      svg('path', { d: 'M-10 10V-10H3V-5M-10 10H-6M-6 -2L-2 -4L3 -2L6 1H10M3 -2L0 4L-4 9M0 4L6 5L8 10' }),
      svg('circle', { cx: 5, cy: -7, r: 2, fill: 'white', stroke: 'none' }),
    );
    return icon;
  }
  function badge() {
    const icon = svg('svg', { 'aria-hidden': true, viewBox: '-15 -15 30 30', width: '100%', height: '100%' });
    icon.append(exitIcon());
    return icon;
  }
  const directions = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
  function originalExits(f) {
    return f.raw.exits.map(([x, y, dx, dy, out], i) => ({
      door: f.raw.doors.findIndex(([a, b]) => Math.hypot(x - a, y - b) < 8),
      direction: (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) + 8) % 8,
      kind: 'emergency',
      label: f.id === '1F' ? ['후문', '정문', '외부 출구', '계단 입구'][i] : out ? '외부 출구' : '계단 쪽',
    }));
  }
  function applyExits(f, entries) {
    const original = originalExits(f);
    if (
      !Array.isArray(entries) ||
      entries.length !== original.length ||
      new Set(entries.map((e) => e?.door)).size !== original.length ||
      entries.some(
        (e) =>
          !e ||
          !Number.isInteger(e.door) ||
          !f.raw.doors[e.door] ||
          !Number.isInteger(e.direction) ||
          !directions[e.direction] ||
          !['exit', 'emergency'].includes(e.kind) ||
          typeof e.label !== 'string' ||
          !e.label.trim() ||
          e.label.length > 16,
      )
    )
      entries = original;
    const exits = entries.map((e, i) => {
      const raw = f.raw.exits[i];
      if (e.door === original[i].door && e.direction === original[i].direction) return raw;
      const [x, y] = f.raw.doors[e.door],
        angle = (e.direction * Math.PI) / 4;
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      return [x, y, dx, dy, inside(x + dx * 14, y + dy * 14, f.raw.slab) ? 0 : 1];
    });
    // 원본 2층은 같은 문을 공간과 출구로 각각 표시한다. 문이 바뀌면 이전 표지를 남기지 않는다.
    const labels = new Map();
    const rooms = f.rooms.map((room) => {
      if (room.name !== '비상구' || room.raw.c !== 'gate' || !room.raw.r) return room;
      const [x1, y1, x2, y2] = room.raw.r;
      const gate = original.find(({ door }) => {
        const [x, y] = f.raw.doors[door];
        return x >= x1 && x <= x2 && y >= y1 && y <= y2;
      });
      if (!gate) return room;
      const exitIndex = entries.findIndex((e) => e.door === gate.door);
      const name = exitIndex < 0 ? '출입 공간' : exitName({ entries }, exitIndex);
      const raw = { ...room.raw, n: name };
      labels.set(room.raw, raw);
      return { ...room, raw, exitIndex, name, label: name };
    });
    const raw = { ...f.raw, exits, rooms: f.raw.rooms.map((r) => labels.get(r) || r) };
    return { ...f, raw, rooms, entries, exits: exits.map((e) => e.slice(0, 2)) };
  }
  const configuredFloors = (shared) => floors.map((f) => applyExits(f, shared?.floors?.[f.id]));
  const exitName = (f, i) => (f.entries?.[i].kind === 'exit' ? '출구 ' : '비상구 ') + (i + 1);
  // 운영자의 초안 도구. 통로와 문 앞에서만 꺾으며 방 내부를 가로지르는 후보는 버린다.
  // 동선을 찾지 못해도 직선으로 대체하거나 현장 확인 상태를 부여하지 않는다.
  function corridorVia(f, here, index) {
    if (f.id !== here.floor || !f.exits[index] || !validPoint(here.point, f)) return null;
    const preset = defaults();
    const [x, y] = here.point,
      [gx, gy, dx, dy] = f.raw.exits[index];
    const original = floors.find((v) => v.id === f.id).raw.exits[index];
    if (
      f.id === preset.floor &&
      x === preset.point[0] &&
      y === preset.point[1] &&
      original.every((v, j) => v === f.raw.exits[index][j]) &&
      clearPath(f, preset, index)
    )
      return preset.routes[index].via;
    const blocks = f.raw.rooms.filter((r) => !['gate', 'hall'].includes(r.c)).map(pts);
    const allowed = ([u, v]) => inside(u, v, f.raw.slab) && !blocks.some((poly) => inside(u, v, poly));
    if (!allowed(here.point)) return null;
    const walks = (a, b) => {
      const count = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 5));
      for (let j = 0; j < count; j++)
        if (!allowed([a[0] + ((b[0] - a[0]) * j) / count, a[1] + ((b[1] - a[1]) * j) / count])) return false;
      return true;
    };
    const candidates = [];
    const consider = (via) => {
      const path = [here.point];
      for (const point of via) {
        const a = path.at(-1);
        if (Math.hypot(a[0] - point[0], a[1] - point[1]) > 1) path.push(point);
      }
      // 중간의 같은 직선 위 점만 제거한다. 코너를 가로지르는 단축은 하지 않는다.
      for (let j = 1; j < path.length - 1;) {
        const [a, b] = path[j - 1],
          [c, d] = path[j],
          [u, v] = path[j + 1];
        if ((c - a) * (v - d) === (d - b) * (u - c) && (c - a) * (u - c) + (d - b) * (v - d) >= 0) path.splice(j, 1);
        else j++;
      }
      const route = { via: path.slice(1) };
      if (!clearPath(f, { point: here.point, routes: { [index]: route } }, index)) return;
      path.push([gx, gy]);
      let distance = 0;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        if (!walks(a, b)) return;
        distance += Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
      candidates.push({ score: distance + path.length * 18, via: route.via });
    };
    const axes = f.raw.doors.map(([a, b]) => [Math.round(a), Math.round(b)]);
    if (f.id === '1F') axes.push([1090, 796], [1082, 693], [1428, 467]);
    for (const back of [36, 62, 22]) {
      const u = Math.round(gx - dx * back),
        v = Math.round(gy - dy * back);
      if (!allowed([u, v])) continue;
      consider([
        [x, v],
        [u, v],
      ]);
      consider([
        [u, y],
        [u, v],
      ]);
      for (const [a, b] of axes) {
        if (a >= Math.min(x, u) - 180 && a <= Math.max(x, u) + 180)
          consider([
            [a, y],
            [a, v],
            [u, v],
          ]);
        if (b >= Math.min(y, v) - 180 && b <= Math.max(y, v) + 180)
          consider([
            [x, b],
            [u, b],
            [u, v],
          ]);
      }
    }
    return candidates.sort((a, b) => a.score - b.score)[0]?.via ?? null;
  }
  function trail(group, points, scale, valid) {
    group.classList.add('fg-route');
    if (!valid) group.classList.add('invalid');
    for (const cls of ['outline', 'track', 'flow'])
      group.append(svg('polyline', { points: points.join(' '), class: cls, fill: 'none' }));
    if (!valid) return;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1],
        [x, y] = points[i],
        len = Math.hypot(x - a, y - b);
      if (len < 12 * scale) continue;
      const angle = (Math.atan2(y - b, x - a) * 180) / Math.PI;
      const count = Math.min(80, Math.max(1, Math.floor(len / (30 * scale))));
      for (let j = 0; j < count; j++) {
        const t = (j + 0.5) / count;
        group.append(
          svg('path', {
            d: 'M-4-5L2 0L-4 5',
            class: 'chevron',
            transform:
              'translate(' +
              (a + t * (x - a)) +
              ' ' +
              (b + t * (y - b)) +
              ') rotate(' +
              angle +
              ') scale(' +
              scale +
              ')',
          }),
        );
      }
    }
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) {
      const dot = svg('g', { class: 'fg-runner' });
      dot.append(
        svg('circle', { r: 10 * scale, fill: '#ecff80', opacity: 0.36 }),
        svg('circle', { r: 5.8 * scale, stroke: '#004734', 'stroke-width': 1.6 * scale, fill: '#f4ff8a' }),
      );
      const length = points.slice(1).reduce((d, p, i) => d + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
      const duration = Math.min(6, Math.max(1.65, length / (105 * scale)));
      dot.append(
        svg('animateMotion', {
          dur: duration.toFixed(2) + 's',
          repeatCount: 'indefinite',
          calcMode: 'paced',
          path: 'M' + points.join('L'),
        }),
      );
      group.append(dot);
    }
  }
  // 콘솔, WebGL 대체 화면, 3D 투영 레이어가 같은 점과 규칙을 쓴다.
  function links(root, f, here, { mode, index = -1, project = (p) => p, scale = 1 }) {
    if (!mode || f.id !== here?.floor) return;
    if (mode === 'paths' && !confirmed(f, here, index)) index = -1;
    const start = project(here.point);
    const ids = f.exits.map((_, i) => i).sort((a, b) => Number(a === index) - Number(b === index));
    let drawn = 0;
    for (const i of ids) {
      const selected = i === index;
      const valid = clearPath(f, here, i);
      const editing = mode === 'edit' && selected;
      const reviewed = valid && here.routes[i]?.verified === true;
      if (!editing && (!valid || (mode === 'paths' && !reviewed))) continue;
      const group = svg('g', { 'data-exit': i, 'aria-hidden': true });
      trail(group, [start, ...here.routes[i].via.map((p) => project(p)), project(f.exits[i])], scale, valid);
      if (selected) group.classList.add('selected');
      else if (index >= 0) group.classList.add('secondary');
      if (!reviewed) group.classList.add('draft');
      root.append(group);
      drawn++;
    }
    if (drawn) root.append(svg('circle', { cx: start[0], cy: start[1], r: 7 * scale, class: 'fg-origin' }));
  }
  function annotate(root, f, here, index, selectExit, mode = '') {
    const same = f.id === here?.floor,
      scale = f.box[2] / 750;
    links(root, f, here, { mode, index, scale });
    f.exits.forEach(([a, b], i) => {
      const marker = svg('g', {
        class: 'fg-exit' + (i === index ? ' active' : ''),
        role: 'button',
        tabindex: 0,
        'aria-label': exitName(f, i),
        'data-kind': f.entries?.[i]?.kind || 'emergency',
        transform: 'translate(' + a + ' ' + b + ') scale(' + scale + ')',
      });
      marker.append(
        svg('rect', { x: -22, y: -22, width: 44, height: 44, fill: 'transparent', stroke: 'none' }),
        svg('rect', { x: -15, y: -15, width: 30, height: 30, rx: 6 }),
        exitIcon(),
      );
      const entry = f.entries?.[i] || originalExits(f)[i];
      const arrows = svg('g', {
        transform: 'rotate(' + entry.direction * 45 + ')',
        'aria-hidden': true,
        class: 'fg-map-arrow',
      });
      arrows.append(
        svg('path', {
          d: 'M19-5l5 5-5 5M26-5l5 5-5 5',
          stroke: entry.kind === 'exit' ? '#234d9c' : '#007454',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        }),
      );
      marker.append(
        arrows,
        svg('circle', { cx: 15, cy: -15, r: 9, fill: '#10283c' }),
        svg(
          'text',
          {
            x: 15,
            y: -11,
            fill: 'white',
            stroke: 'none',
            'font-size': 12,
            'font-weight': 800,
            'text-anchor': 'middle',
          },
          String(i + 1),
        ),
      );
      marker.onclick = (e) => {
        e.stopPropagation();
        selectExit(i);
      };
      marker.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') selectExit(i);
      };
      root.append(marker);
    });
    if (same) {
      const pin = svg('g', {
        class: 'fg-pin',
        transform: 'translate(' + here.point.join(' ') + ') scale(' + scale + ')',
      });
      const body = svg('g', { class: 'fg-bounce' });
      body.append(
        svg('path', { d: 'M0 0C-4 -7 -13 -15 -13 -24A13 13 0 1 1 13 -24C13 -15 4 -7 0 0Z' }),
        svg('circle', { cy: -24, r: 5, fill: 'white', stroke: 'none' }),
      );
      pin.append(svg('circle', { r: 5 }), body);
      root.append(pin);
    }
  }
  global.NarooMap = {
    floors,
    revision,
    originalExits,
    applyExits,
    configuredFloors,
    directions,
    links,
    exitName,
    clearPath,
    walkable,
    trail,
    corridorVia,
    settings,
    defaults,
    plan,
    annotate,
    confirmed,
    validPoint,
    badge,
    source: { C, WT, mid, pts, inside, wallsOf, roomPaint },
  };
})(window);
