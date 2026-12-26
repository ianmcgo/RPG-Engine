plugin({
  name: 'GIFs and videos',
  about: 'Shows your own GIFs and MP4 videos when an event runs: over the whole screen, in a window, or on the map.',
  how: 'Tap the map name, Edit GIFs and videos, and add your files. Then Events tool, tap someone or an empty square, type “gif” or “video” in the box under What happens, and pick the file. To have one on the map all the time, set the event to start by itself, and the step to go on until it is hidden.',
  steps: {
    show: {
      label: 'Show GIF or video', words: 'gif mp4 video movie film clip animation picture cutscene play show',
      fields: [
        { key: 'film', kind: 'film', label: 'Which one' },
        { key: 'where', kind: 'pick', label: 'Where', from: [['mid', 'In the middle of the screen'], ['top', 'At the top of the screen'], ['full', 'Over the whole screen'], ['this', 'On the map, at this event'], ['player', 'On the map, at the player']], value: 'mid' },
        { key: 'part', kind: 'value', label: 'Width, % of the screen', value: 80, min: 5, max: 100, when: { where: ['mid', 'top'] } },
        { key: 'squares', kind: 'value', label: 'Width in squares', value: 2, min: 0.25, max: 40, when: { where: ['this', 'player'] } },
        { key: 'time', kind: 'pick', label: 'How long', from: [['once', 'Once, to its end'], ['secs', 'Over and over, for some seconds'], ['stay', 'Over and over, until it is hidden']], value: 'once' },
        { key: 'secs', kind: 'value', label: 'Seconds', value: 5, min: 0.1, max: 600, when: { time: ['secs'] } },
        { key: 'then', kind: 'pick', label: 'Meanwhile', from: [['wait', 'The event waits until it is over'], ['go', 'The event goes on at once']], value: 'wait', when: { time: ['once', 'secs'] } },
        { key: 'skip', kind: 'pick', label: 'Skipping', from: [['yes', 'The player can skip it'], ['no', 'No skipping']], value: 'yes', when: { time: ['once', 'secs'], then: ['wait'] } },
        { key: 'sound', kind: 'pick', label: 'Sound of a video', from: [['alone', 'With its sound, and the music quiet'], ['mix', 'With its sound over the music'], ['no', 'Without its sound']], value: 'alone' },
      ],
      *run(step, game) {
        const squares = step.where === 'this' || step.where === 'player';
        yield* game.film(step.film, { where: step.where, width: game.value(squares ? step.squares : step.part), time: step.time, seconds: game.value(step.secs), wait: step.then === 'wait', skip: step.skip === 'yes', sound: step.sound });
      },
    },
    hide: {
      label: 'Hide GIF or video', words: 'gif mp4 video movie film clip stop remove close',
      fields: [{ key: 'film', kind: 'film', label: 'Which one', all: true, value: -1 }],
      run(step, game) { game.hideFilm(step.film === -1 ? null : step.film); },
    },
  },
});
