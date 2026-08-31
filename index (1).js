const gameMenu = document.getElementById('gameMenu')
const startBtn = document.getElementById('startBtn')
const restartBtn = document.getElementById('restartBtn')
const nextLevelBtn = document.getElementById('nextLevelBtn')
const displayText = document.getElementById('displayText')
const winnerLabel = document.getElementById('winnerLabel')
const roundLabel = document.getElementById('roundLabel')

let gameStarted = false
let gameOver = false
let round = 1
// Original health was 100 — tripled per request.
const HEALTH_MAX = 300
// Total number of rounds in the game (was unlimited/"6"), now fixed at 4.
const MAX_ROUND = 4
// Round length in seconds for each of the 4 rounds: 90, 80, 70, 60.
const ROUND_SECONDS_BY_ROUND = [90, 80, 70, 60]

function roundSecondsForRound(r) {
  return ROUND_SECONDS_BY_ROUND[r - 1] ?? ROUND_SECONDS_BY_ROUND[ROUND_SECONDS_BY_ROUND.length - 1]
}
// Becomes true once the KO'd fighter's death animation has finished
// playing and the winner screen has actually been shown — lets the
// death animation run to completion instead of freezing mid-way.
let winnerScreenShown = false

const canvas = document.querySelector('canvas')
const c = canvas.getContext('2d')

// Responsive canvas — resize is throttled to one update per animation
// frame so dragging/rotating a window doesn't cause layout thrashing.
function resizeCanvas() {
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
}

resizeCanvas()

let resizeQueued = false
window.addEventListener('resize', () => {
  if (resizeQueued) return
  resizeQueued = true
  requestAnimationFrame(() => {
    resizeCanvas()
    resizeQueued = false
  })
})

const gravity = 0.7

// ---------- Visual polish: hit flash + screen shake ----------
const hitFlash = document.getElementById('hitFlash')
let hitEffectTimeout = null

function triggerHitEffects() {
  hitFlash.classList.add('flash')
  canvas.style.transform = `translate(${(Math.random() - 0.5) * 12}px, ${(Math.random() - 0.5) * 12}px)`

  clearTimeout(hitEffectTimeout)
  hitEffectTimeout = setTimeout(() => {
    hitFlash.classList.remove('flash')
    canvas.style.transform = 'translate(0, 0)'
  }, 90)
}

const background = new Sprite({
  position: {
    x: 0,
    y: 0
  },
  imageSrc: './img/background2.png'
})

const player = new Fighter({
  position: {
    x: canvas.width * 0.1,
    y: canvas.height * 0.3
  },
  velocity: {
    x: 0,
    y: 0
  },
  imageSrc: './img/samuraiMack/Idle.png',
  framesMax: 8,
  scale: 2.5,
  offset: {
    x: 215,
    y: 157
  },
  sprites: {
    idle: {
      imageSrc: './img/samuraiMack/Idle.png',
      framesMax: 8
    },
    run: {
      imageSrc: './img/samuraiMack/Run.png',
      framesMax: 8
    },
    jump: {
      imageSrc: './img/samuraiMack/Jump.png',
      framesMax: 2
    },
    fall: {
      imageSrc: './img/samuraiMack/Fall.png',
      framesMax: 2
    },
    attack1: {
      imageSrc: './img/samuraiMack/Attack1.png',
      framesMax: 6
    },
    takeHit: {
      imageSrc: './img/samuraiMack/Take Hit - white silhouette.png',
      framesMax: 4
    },
    death: {
      imageSrc: './img/samuraiMack/Death.png',
      framesMax: 6
    }
  },
  attackBox: {
    offset: {
      x: 100,
      y: 50
    },
    width: 160,
    height: 50
  }
})

const enemy = new Fighter({
  position: {
    x: canvas.width * 0.7,
    y: canvas.height * 0.3
  },
  velocity: {
    x: 0,
    y: 0
  },
  color: 'blue',
  imageSrc: './img/kenji/Idle.png',
  framesMax: 4,
  scale: 2.5,
  offset: {
    x: 215,
    y: 167
  },
  sprites: {
    idle: {
      imageSrc: './img/kenji/Idle.png',
      framesMax: 4
    },
    run: {
      imageSrc: './img/kenji/Run.png',
      framesMax: 8
    },
    jump: {
      imageSrc: './img/kenji/Jump.png',
      framesMax: 2
    },
    fall: {
      imageSrc: './img/kenji/Fall.png',
      framesMax: 2
    },
    attack1: {
      imageSrc: './img/kenji/Attack1.png',
      framesMax: 4
    },
    takeHit: {
      imageSrc: './img/kenji/Take hit.png',
      framesMax: 3
    },
    death: {
      imageSrc: './img/kenji/Death.png',
      framesMax: 7
    }
  },
  attackBox: {
    offset: {
      x: -170,
      y: 50
    },
    width: 170,
    height: 50
  }
})

const keys = {
  a: { pressed: false },
  d: { pressed: false },
  ArrowRight: { pressed: false },
  ArrowLeft: { pressed: false }
}

// ---------- Game flow helpers ----------

function showWinnerScreen({ player, enemy }) {
  if (player.health === enemy.health) {
    winnerLabel.textContent = 'TIE'
    winnerLabel.style.color = 'var(--white)'
  } else if (player.health > enemy.health) {
    winnerLabel.textContent = 'PLAYER 1 WINS'
    winnerLabel.style.color = 'var(--red)'
  } else {
    winnerLabel.textContent = 'PLAYER 2 WINS'
    winnerLabel.style.color = 'var(--blue)'
  }

  // Only offer another round if there's one left — the game is capped
  // at MAX_ROUND rounds total.
  if (round >= MAX_ROUND) {
    nextLevelBtn.style.display = 'none'
  } else {
    nextLevelBtn.style.display = ''
  }

  displayText.classList.add('show')
}

function resetFighter(fighter, x) {
  fighter.position = { x: canvas.width * x, y: canvas.height * 0.3 }
  fighter.velocity = { x: 0, y: 0 }
  fighter.health = HEALTH_MAX
  fighter.isAttacking = false
  fighter.isJumping = false
  fighter.dead = false
  fighter.framesHold = 5

  // Set the idle sprite directly rather than via switchSprite(), since
  // switchSprite() guards against interrupting a death animation by
  // checking the current image — which would still be the death sprite
  // at this point and cause the guard to swallow the reset silently.
  fighter.image = fighter.sprites.idle.image
  fighter.framesMax = fighter.sprites.idle.framesMax
  fighter.framesCurrent = 0
}

function resetGame() {
  clearTimeout(timerId)
  timerActive = false

  gameOver = false
  winnerScreenShown = false
  resetFighter(player, 0.1)
  resetFighter(enemy, 0.7)

  document.getElementById('playerHealth').style.width = '100%'
  document.getElementById('enemyHealth').style.width = '100%'

  timer = roundSecondsForRound(round)
  document.querySelector('#timer').textContent = timer

  roundLabel.textContent = `ROUND ${round} / ${MAX_ROUND}`

  displayText.classList.remove('show')

  decreaseTimer()
}

// ---------- Main loop ----------

function animate() {
  window.requestAnimationFrame(animate)

  if (!gameStarted) return

  c.fillStyle = 'black'
  c.fillRect(0, 0, canvas.width, canvas.height)

  background.update()

  c.fillStyle = 'rgba(255,255,255,0.15)'
  c.fillRect(0, 0, canvas.width, canvas.height)

  // Game over — let whichever fighter was KO'd finish playing their
  // death animation frame-by-frame instead of freezing on whatever
  // frame they happened to be on the instant health hit 0. The winner
  // (if any) just stays frozen on their last pose the whole time.
  if (gameOver) {
    player.drawShadow()
    enemy.drawShadow()

    if (player.health <= 0 && !player.dead) {
      if (player.framesCurrent === player.sprites.death.framesMax - 1) {
        player.dead = true
        player.draw()
      } else {
        player.update()
      }
    } else {
      player.draw()
    }

    if (enemy.health <= 0 && !enemy.dead) {
      if (enemy.framesCurrent === enemy.sprites.death.framesMax - 1) {
        enemy.dead = true
        enemy.draw()
      } else {
        enemy.update()
      }
    } else {
      enemy.draw()
    }

    const playerDone = player.health > 0 || player.dead
    const enemyDone = enemy.health > 0 || enemy.dead

    if (!winnerScreenShown && playerDone && enemyDone) {
      winnerScreenShown = true
      showWinnerScreen({ player, enemy })
    }

    return
  }

  player.drawShadow()
  enemy.drawShadow()

  player.update()
  enemy.update()

  player.velocity.x = 0
  enemy.velocity.x = 0

  // Player movement

  if (keys.a.pressed && player.lastKey === 'a') {
    player.velocity.x = -12
    player.switchSprite('run')
  } else if (keys.d.pressed && player.lastKey === 'd') {
    player.velocity.x = 12
    player.switchSprite('run')
  } else {
    player.switchSprite('idle')
  }

  if (player.velocity.y < 0) {
    player.switchSprite('jump')
  } else if (player.velocity.y > 0) {
    player.switchSprite('fall')
  }

  // Enemy movement
  if (keys.ArrowLeft.pressed && enemy.lastKey === 'ArrowLeft') {
    enemy.velocity.x = -12
    enemy.switchSprite('run')
  } else if (keys.ArrowRight.pressed && enemy.lastKey === 'ArrowRight') {
    enemy.velocity.x = 12
    enemy.switchSprite('run')
  } else {
    enemy.switchSprite('idle')
  }

  if (enemy.velocity.y < 0) {
    enemy.switchSprite('jump')
  } else if (enemy.velocity.y > 0) {
    enemy.switchSprite('fall')
  }

  // Player hits enemy
  if (
    rectangularCollision({
      rectangle1: player,
      rectangle2: enemy
    }) &&
    player.isAttacking &&
    player.framesCurrent === 4
  ) {
    enemy.takeHit()
    player.isAttacking = false
    triggerHitEffects()

    document.getElementById('enemyHealth').style.width = Math.max(0, (enemy.health / HEALTH_MAX) * 100) + '%'
  }

  if (player.isAttacking && player.framesCurrent === 4) {
    player.isAttacking = false
  }

  // Enemy hits player
  if (
    rectangularCollision({
      rectangle1: enemy,
      rectangle2: player
    }) &&
    enemy.isAttacking &&
    enemy.framesCurrent === 2
  ) {
    player.takeHit()
    enemy.isAttacking = false
    triggerHitEffects()

    document.getElementById('playerHealth').style.width = Math.max(0, (player.health / HEALTH_MAX) * 100) + '%'
  }

  if (enemy.isAttacking && enemy.framesCurrent === 2) {
    enemy.isAttacking = false
  }

  // Game over
  if (enemy.health <= 0 || player.health <= 0) {
    clearTimeout(timerId)
    timerActive = false
    gameOver = true
    player.velocity.x = 0
    player.velocity.y = 0
    enemy.velocity.x = 0
    enemy.velocity.y = 0

    // Slow the death animation down so it's clearly visible instead of
    // flashing through its frames in a fraction of a second.
    if (player.health <= 0) player.framesHold = 9
    if (enemy.health <= 0) enemy.framesHold = 9
  }
}

animate()

const gameKeys = new Set([
  'w', 'a', 'd', ' ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'
])

window.addEventListener('keydown', (event) => {
  if (gameOver) return

  // Never hijack keystrokes while the person is typing into a text field.
  // Also don't intercept anything before the match has actually started
  // (start menu screen).
  const typingIntoField =
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLTextAreaElement

  if (typingIntoField || !gameStarted) return

  // If Start/Restart still has keyboard focus after being clicked, the
  // browser's default behavior fires another click on it whenever Space
  // (or Enter) is pressed — which is what was silently restarting the
  // game or double-counting the timer. Blurring it here, and blocking
  // the default action for every key the game actually uses, removes
  // that path entirely.
  if (gameKeys.has(event.key)) {
    event.preventDefault()
    if (document.activeElement instanceof HTMLButtonElement) {
      document.activeElement.blur()
    }
  }

  if (!player.dead) {
    switch (event.key) {
      case 'd':
        keys.d.pressed = true
        player.lastKey = 'd'
        break
      case 'a':
        keys.a.pressed = true
        player.lastKey = 'a'
        break
      case 'w':
        // Only launch a jump if the player is standing on the ground —
        // stops the jump key from being mashed for repeated/infinite jumps.
        if (!player.isJumping) {
          player.velocity.y = -20
          player.isJumping = true
        }
        break
      case ' ':
        event.preventDefault()
        player.attack()
        break
    }
  }

  if (!enemy.dead) {
    switch (event.key) {
      case 'ArrowRight':
        keys.ArrowRight.pressed = true
        enemy.lastKey = 'ArrowRight'
        break
      case 'ArrowLeft':
        keys.ArrowLeft.pressed = true
        enemy.lastKey = 'ArrowLeft'
        break
      case 'ArrowUp':
        if (!enemy.isJumping) {
          enemy.velocity.y = -20
          enemy.isJumping = true
        }
        break
      case 'ArrowDown':
        enemy.attack()
        break
    }
  }
})

window.addEventListener('keyup', (event) => {
  switch (event.key) {
    case 'd':
      keys.d.pressed = false
      break
    case 'a':
      keys.a.pressed = false
      break
  }

  switch (event.key) {
    case 'ArrowRight':
      keys.ArrowRight.pressed = false
      break
    case 'ArrowLeft':
      keys.ArrowLeft.pressed = false
      break
  }
})

startBtn.addEventListener('click', () => {
  gameStarted = true
  gameMenu.classList.add('hidden')
  resetGame()
  startBtn.blur()
})

restartBtn.addEventListener('click', () => {
  round = 1
  resetGame()
  restartBtn.blur()
})

nextLevelBtn.addEventListener('click', () => {
  if (round < MAX_ROUND) round += 1
  resetGame()
  nextLevelBtn.blur()
})
