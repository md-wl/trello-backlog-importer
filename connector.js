window.TrelloPowerUp.initialize({
  'board-buttons': function (t) {
    return [
      {
        text: 'Import CSV to Backlog',
        callback: function (tr) {
          return tr.modal({
            url: './index.html',
            height: 520,
            title: 'Import Cards to Backlog'
          });
        }
      }
    ];
  }
});
