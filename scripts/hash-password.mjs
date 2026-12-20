#!/usr/bin/env node
/**
 * Genera un hash scrypt para ADMIN_PASSWORD_HASH (.env).
 *
 * Uso recomendado (entrada oculta):
 *   npm run admin:hash-password
 *
 * Uso rápido (la contraseña queda en el historial del shell):
 *   npm run admin:hash-password -- "tu-contraseña"
 */
import { randomBytes, scryptSync } from 'node:crypto'

const MIN_LENGTH = 8

function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('La entrada no es interactiva. Pasa la contraseña como argumento entre comillas.'))
      return
    }

    const stdin = process.stdin
    const stdout = process.stdout
    let value = ''

    stdout.write(question)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')

    const cleanup = () => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.removeListener('data', onData)
    }

    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\u0003') {
          cleanup()
          stdout.write('\n')
          reject(new Error('Cancelado.'))
          return
        }
        if (char === '\r' || char === '\n') {
          cleanup()
          stdout.write('\n')
          resolve(value)
          return
        }
        if (char === '\u007f' || char === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1)
            stdout.write('\b \b')
          }
          continue
        }
        if (char >= ' ') {
          value += char
          stdout.write('*')
        }
      }
    }

    stdin.on('data', onData)
  })
}

async function main() {
  const fromArgs = process.argv.slice(2).join(' ')
  const password = fromArgs || (await askHidden('Contraseña para el panel admin: '))

  if (password.length < MIN_LENGTH) {
    console.error(`La contraseña debe tener al menos ${MIN_LENGTH} caracteres.`)
    process.exitCode = 1
    return
  }

  if (!fromArgs) {
    const confirmation = await askHidden('Repite la contraseña: ')
    if (confirmation !== password) {
      console.error('Las contraseñas no coinciden.')
      process.exitCode = 1
      return
    }
  }

  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, 64)
  const encoded = `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`

  console.log('\nCopia esta línea en tu .env (sustituye la anterior si existe):')
  console.log(`ADMIN_PASSWORD_HASH=${encoded}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Error inesperado.')
  process.exitCode = 1
})
