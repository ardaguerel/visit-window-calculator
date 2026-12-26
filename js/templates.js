/* Example schedules. Synthetic: not taken from any real protocol. */
window.VWC_TEMPLATES = {
  blank: function () { return []; },

  onc: function () {
    var v = [
      { id: 'scr', name: 'Screening', ref: 'anchor', day: -28, minus: 0, plus: 27 },
      { id: 'c1d1', name: 'C1D1', ref: 'anchor', day: 1, minus: 0, plus: 0 },
      { id: 'c1d8', name: 'C1D8', ref: 'c1d1', day: 7, minus: 1, plus: 1 },
      { id: 'c1d15', name: 'C1D15', ref: 'c1d1', day: 14, minus: 1, plus: 1 }
    ];
    var prev = 'c1d1';
    for (var n = 2; n <= 6; n++) {
      var id = 'c' + n + 'd1';
      v.push({ id: id, name: 'C' + n + 'D1', ref: prev, day: 21, minus: 3, plus: 3 });
      prev = id;
    }
    v.push({ id: 'eot', name: 'End of treatment', ref: prev, day: 21, minus: 0, plus: 7 });
    v.push({ id: 'sfu', name: 'Safety follow-up (30 d)', ref: 'eot', day: 30, minus: 7, plus: 7 });
    return v.map(function (x) { x.unit = 'd'; return x; });
  },

  fixed: function () {
    var rows = [
      ['Screening', -14, 0, 13], ['Day 1 (baseline)', 1, 0, 0], ['Week 1', 8, 1, 1], ['Week 2', 15, 1, 1],
      ['Week 4', 29, 3, 3], ['Week 8', 57, 3, 3], ['Week 12', 85, 3, 3],
      ['Week 24', 169, 7, 7], ['Week 52 / EoS', 365, 14, 14]
    ];
    return rows.map(function (r, i) {
      return { id: 'f' + i, name: r[0], ref: 'anchor', day: r[1], unit: 'd', minus: r[2], plus: r[3] };
    });
  },

  followup: function () {
    var rows = [
      ['Screening', 'anchor', -21, 'd', 0, 20], ['Infusion', 'anchor', 1, 'd', 0, 0], ['Day 7', 'g1', 6, 'd', 1, 1],
      ['Day 14', 'g1', 13, 'd', 2, 2], ['Day 28', 'g1', 27, 'd', 3, 3], ['Month 3', 'g1', 3, 'm', 7, 7],
      ['Month 6', 'g1', 6, 'm', 14, 14], ['Month 9', 'g1', 9, 'm', 14, 14], ['Month 12', 'g1', 12, 'm', 14, 14],
      ['Month 18', 'g1', 18, 'm', 28, 28], ['Month 24', 'g1', 24, 'm', 28, 28]
    ];
    return rows.map(function (r, i) {
      return { id: 'g' + i, name: r[0], ref: r[1], day: r[2], unit: r[3], minus: r[4], plus: r[5] };
    });
  }
};
