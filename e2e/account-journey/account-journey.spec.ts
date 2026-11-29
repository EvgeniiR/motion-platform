import { expect, type Page } from '@playwright/test'
import { catalog } from '../../src/content/catalog'
import { makeTestPassword, oauthTeacher, test } from '../support/shared-account-host'

const initialLesson = 'Велосипедисты едут вдогонку'
const savedLesson = 'Урок о движении к встрече'
const draftNote = 'Сравним пути велосипедистов за одинаковое время.'
const namedNote = 'Отметим общую координату в момент встречи.'
const libraryName = { name: 'Библиотека', exact: true }
const signInHeading = { name: 'Вход в Math Platform', exact: true }
const sentHeading = { name: 'Проверьте почту', exact: true }
const expiredHeading = { name: 'Ссылка недействительна', exact: true }
const resetHeading = { name: 'Задайте новый пароль', exact: true }
const saveAccessTitle = { name: 'Сохранение урока в аккаунте', exact: true }
const saveTitle = { name: 'Сохранить урок', exact: true }
const signOutTitle = { name: 'Выход из аккаунта', exact: true }
const discardLocal = { name: 'Подтверждаю удаление копий и правок из этого браузера', exact: true }
const editorButton = { name: 'Открыть на этом устройстве', exact: true }

function library(page: Page) {
  return page.getByRole('dialog', libraryName)
}

function accessDialog(page: Page) {
  return page.getByRole('dialog', { name: /^(Библиотека|Аккаунт Math Platform|Сохранение урока в аккаунте)$/ })
}

async function openAccount(page: Page) {
  await page.getByRole('button', libraryName).click()
  await library(page).getByRole('button', { name: 'Мои задачи', exact: true }).click()
  await library(page).getByRole('button', { name: 'В аккаунте', exact: true }).click()
}

async function beginAtBoard(page: Page, origin: string) {
  await page.goto(origin + '/motion/')
  await openAccount(page)
  await expect(accessDialog(page).getByRole('heading', signInHeading)).toBeVisible()
}

async function register(page: Page, email: string, password: string) {
  await accessDialog(page).getByRole('button', { name: 'Создать аккаунт', exact: true }).click()
  await accessDialog(page).getByLabel('Почта', { exact: true }).fill(email)
  await accessDialog(page).getByLabel('Пароль', { exact: true }).fill(password)
  await accessDialog(page).getByRole('button', { name: 'Отправить ссылку для подтверждения', exact: true }).click()
  await expect(accessDialog(page).getByRole('heading', sentHeading)).toBeVisible()
  await expect(accessDialog(page).getByText(email, { exact: true })).toBeVisible()
  return accessDialog(page).getByRole('status').filter({ hasText: 'Откройте ссылку из письма.' }).innerText()
}

async function beginThroughSave(page: Page, origin: string, name: string) {
  await page.goto(origin + '/motion/')
  const board = page.getByRole('banner')
  await expect(board.getByRole('button', { name: 'Войти', exact: true })).toBeVisible()
  await board.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const save = page.getByRole('dialog', saveTitle)
  await save.getByLabel('Название версии', { exact: true }).fill(name)
  await save.getByRole('radio', { name: 'В аккаунте', exact: true }).check()
  await save.getByRole('button', { name: 'Войти в аккаунт', exact: true }).click()
  await expect(page.getByRole('dialog', saveAccessTitle).getByText(name, { exact: true })).toBeVisible()
}

async function signIn(page: Page, email: string, password: string) {
  await accessDialog(page).getByLabel('Почта', { exact: true }).fill(email)
  await accessDialog(page).getByLabel('Пароль', { exact: true }).fill(password)
  await accessDialog(page).getByRole('button', { name: 'Войти', exact: true }).click()
}

async function followLetter(page: Page, link: URL) {
  try {
    await page.goto(link.href)
  } catch {
    throw new Error('Chromium could not open the same-origin email link.')
  }
  await expect.poll(() => new URL(page.url()).hash === '').toBe(true)
  expect(new URL(page.url()).pathname).toBe('/motion/')
}

async function accountId(page: Page, origin: string) {
  const response = await page.request.get(origin + '/api/auth/me')
  expect(response.status()).toBe(200)
  return (await response.json() as { uid: string }).uid
}

async function expectSignedOut(page: Page, origin: string) {
  const response = await page.request.get(origin + '/api/auth/me')
  expect(response.status()).toBe(401)
}

async function enterResetPassword(page: Page, password: string) {
  await expect(accessDialog(page).getByRole('heading', resetHeading)).toBeVisible()
  await accessDialog(page).getByLabel('Новый пароль', { exact: true }).fill(password)
  await accessDialog(page).getByRole('button', { name: 'Сохранить пароль и войти', exact: true }).click()
}

async function requestRecovery(page: Page, email: string) {
  await accessDialog(page).getByLabel('Почта', { exact: true }).fill(email)
  await accessDialog(page).getByRole('button', { name: 'Отправить ссылку', exact: true }).click()
  await expect(accessDialog(page).getByRole('heading', sentHeading)).toBeVisible()
  await expect(accessDialog(page).getByText(email, { exact: true })).toBeVisible()
  return accessDialog(page).getByRole('status').filter({ hasText: 'Откройте ссылку из письма.' }).innerText()
}

async function openNotebook(page: Page) {
  const field = page.getByRole('textbox', { name: 'Шаг 1', exact: true })
  if (!(await field.isVisible())) await page.getByRole('button', { name: 'Решение', exact: true }).click()
  return field
}

async function assertStoredNote(page: Page, lesson: string, note: string) {
  await library(page).getByRole('button', editorButton).click()
  await expect(library(page)).toBeHidden()
  await expect(page.getByRole('heading', { level: 1, name: lesson, exact: true })).toBeVisible()
  await expect(await openNotebook(page)).toHaveValue(note)
}

test('confirms a registration in its original browser and recovers the saved draft and lesson', async ({
  browser, page, motionHost,
}) => {
  const { origin, takeLink } = motionHost
  const email = 'recovery-teacher@motion.example.test'
  const initialPassword = makeTestPassword()
  const recoveredPassword = makeTestPassword()
  await page.goto(origin + '/motion/')
  await page.getByRole('button', { name: 'Решение', exact: true }).click()
  await page.getByRole('button', { name: 'Добавить шаг', exact: true }).click()
  const authoredStep = page.getByRole('textbox', { name: 'Шаг 1', exact: true })
  await authoredStep.fill(draftNote)

  await openAccount(page)
  const pendingRegistration = await register(page, email, initialPassword)
  await expectSignedOut(page, origin)
  const unverifiedLogin = await page.request.post(origin + '/api/auth/login', {
    headers: { origin }, data: { email, password: initialPassword },
  })
  expect(unverifiedLogin.status()).toBe(401)

  const confirmation = takeLink(email, '/motion/', 'confirm', /Движение: подтвердите адрес/)
  await followLetter(page, confirmation)
  await expect(accessDialog(page).getByRole('heading', { name: 'Подтвердите почту', exact: true })).toBeVisible()
  await accessDialog(page).getByRole('button', { name: 'Подтвердить почту', exact: true }).click()
  await expect(library(page).getByText(email, { exact: true })).toBeVisible()
  const uid = await accountId(page, origin)
  await library(page).getByRole('button', { name: 'Сохранить текущий урок как черновик в аккаунте', exact: true }).click()
  await expect(library(page).getByRole('button', { name: 'Просмотреть черновик', exact: true })).toBeVisible()

  await library(page).getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
  const noteAfterConfirmation = await openNotebook(page)
  await expect(noteAfterConfirmation).toHaveValue(draftNote)
  await noteAfterConfirmation.fill(namedNote)
  await openAccount(page)
  await library(page).getByLabel('Название нового урока').fill(savedLesson)
  await library(page).getByRole('button', { name: 'Сохранить текущий урок в аккаунте', exact: true }).click()
  const savedCard = { name: 'Просмотреть урок «' + savedLesson + '»', exact: true }
  await expect(library(page).getByRole('button', savedCard)).toBeVisible()

  const other = await browser.newContext()
  await motionHost.keepRequestsLocal(other)
  try {
    const recoveryPage = await other.newPage()
    await beginAtBoard(recoveryPage, origin)
    expect(await register(recoveryPage, email, makeTestPassword())).toBe(pendingRegistration)
    takeLink(email, '/motion/', 'reset', /Движение: аккаунт уже существует/)
    await expectSignedOut(recoveryPage, origin)

    await accessDialog(recoveryPage).getByRole('button', { name: 'Вернуться ко входу', exact: true }).click()
    await library(recoveryPage).getByRole('button', { name: 'Забыли пароль?', exact: true }).click()
    const pendingRecovery = await requestRecovery(recoveryPage, email)
    const staleLink = takeLink(email, '/motion/', 'reset', /Движение: восстановление доступа/)
    await motionHost.expireLink(staleLink, 'reset')
    await followLetter(recoveryPage, staleLink)
    await enterResetPassword(recoveryPage, makeTestPassword())
    await expect(accessDialog(recoveryPage).getByRole('heading', expiredHeading)).toBeVisible()

    await accessDialog(recoveryPage).getByRole('button', { name: 'Запросить новую ссылку', exact: true }).click()
    const unknownEmail = 'unknown-teacher@motion.example.test'
    expect(await requestRecovery(recoveryPage, unknownEmail)).toBe(pendingRecovery)
    takeLink(unknownEmail, '/motion/', 'reset', /Движение: задайте пароль/)
    await accessDialog(recoveryPage).getByRole('button', { name: 'Изменить адрес', exact: true }).click()
    await expect(accessDialog(recoveryPage).getByLabel('Почта', { exact: true })).toHaveValue(unknownEmail)
    await requestRecovery(recoveryPage, email)
    const renewal = takeLink(email, '/motion/', 'reset', /Движение: восстановление доступа/)
    await followLetter(recoveryPage, renewal)
    await enterResetPassword(recoveryPage, recoveredPassword)
    await expect(library(recoveryPage).getByText(email, { exact: true })).toBeVisible()
    expect(await accountId(recoveryPage, origin)).toBe(uid)
    await expectSignedOut(page, origin)

    await library(recoveryPage).getByRole('button', { name: 'Просмотреть черновик', exact: true }).click()
    await assertStoredNote(recoveryPage, initialLesson, draftNote)
    await openAccount(recoveryPage)
    await library(recoveryPage).getByRole('button', savedCard).click()
    await assertStoredNote(recoveryPage, savedLesson, namedNote)

    await openAccount(recoveryPage)
    await library(recoveryPage).getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
    const exit = recoveryPage.getByRole('dialog', signOutTitle)
    await exit.getByRole('checkbox', discardLocal).check()
    await exit.getByRole('button', { name: 'Выйти и удалить копии', exact: true }).click()
    await expect(exit).toBeHidden()
    await followLetter(recoveryPage, renewal)
    await enterResetPassword(recoveryPage, makeTestPassword())
    await expect(accessDialog(recoveryPage).getByRole('heading', expiredHeading)).toBeVisible()
    await accessDialog(recoveryPage).getByRole('button', { name: 'Вернуться ко входу', exact: true }).click()
    await signIn(recoveryPage, email, initialPassword)
    await expect(accessDialog(recoveryPage).getByRole('alert')).toHaveText('Проверьте адрес почты и пароль.')
    await signIn(recoveryPage, email, recoveredPassword)
    await expect(library(recoveryPage).getByRole('button', savedCard)).toBeVisible()
    expect(await accountId(recoveryPage, origin)).toBe(uid)
  } finally {
    await other.close()
  }
})

test('shared exit removes only account-derived copies and personal exit keeps them for the same account', async ({ page, motionHost }) => {
  test.setTimeout(120_000)
  const { origin, takeLink } = motionHost
  const email = 'shared-device-teacher@motion.example.test'
  const password = makeTestPassword()
  const guestNote = 'Независимая гостевая запись.'
  const guestCopy = 'Гостевая именованная копия'
  const privateTitle = 'Личный урок преподавателя'
  const privateNote = 'Исходный приватный шаг.'
  const revisedNote = 'Локальная правка, которой пока нет в аккаунте.'
  const secondTabNote = 'Отдельная правка из другой вкладки без свободного места.'
  const privateCopy = 'Именованная локальная копия аккаунта'
  const exit = page.getByRole('dialog', signOutTitle)
  const button = (name: string) => exit.getByRole('button', { name, exact: true })

  await page.goto(origin + '/motion/')
  await page.getByRole('button', { name: 'Решение', exact: true }).click()
  await page.getByRole('button', { name: 'Добавить шаг', exact: true }).click()
  await page.getByRole('textbox', { name: 'Шаг 1', exact: true }).fill(guestNote)
  await page.getByRole('banner').getByRole('button', { name: 'Сохранить', exact: true }).click()
  const save = page.getByRole('dialog', saveTitle)
  await save.getByLabel('Название версии', { exact: true }).fill(guestCopy)
  await save.getByRole('button', { name: 'Сохранить версию', exact: true }).click()
  await openAccount(page)
  await register(page, email, password)
  await followLetter(page, takeLink(email, '/motion/', 'confirm', /Движение: подтвердите адрес/))
  await accessDialog(page).getByRole('button', { name: 'Подтвердить почту', exact: true }).click()
  await expect(library(page).getByText(email, { exact: true })).toBeVisible()

  const uid = await accountId(page, origin)
  const path = origin + '/motion/api/lessons/39393939-0000-4000-8000-000000000000'
  const seed = await page.request.put(path, {
    headers: { origin, 'x-expected-account': uid, 'if-none-match': '*' },
    data: { document: { version: 2, lesson: { ...catalog[0], title: privateTitle }, notes: [{ id: 'test-note', text: privateNote }] } },
  })
  expect(seed.ok()).toBe(true)
  async function openPrivate(tab: Page) {
    await library(tab).getByRole('button', { name: 'Обновить', exact: true }).click()
    await library(tab).getByRole('button', { name: 'Просмотреть урок «' + privateTitle + '»', exact: true }).click()
    await assertStoredNote(tab, privateTitle, privateNote)
  }
  async function editWithoutStorage(tab: Page, note: string) {
      await tab.evaluate(() => {
        const write = Storage.prototype.setItem
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key.startsWith('mathplatform.motion.account-device.')) throw new DOMException('Test quota', 'QuotaExceededError')
          write.call(this, key, value)
        }
        window.addEventListener('test-enable-storage', () => { Storage.prototype.setItem = write }, { once: true })
      })
      await (await openNotebook(tab)).fill(note)

  }
  await openPrivate(page)
  await (await openNotebook(page)).fill(revisedNote)
  await page.getByRole('banner').getByRole('button', { name: 'Сохранить', exact: true }).click()
  await save.getByLabel('Название версии', { exact: true }).fill(privateCopy)
  await save.getByRole('button', { name: 'Сохранить версию', exact: true }).click()
  await page.reload()
  await expect(page.getByRole('heading', { name: privateTitle, exact: true, level: 1 })).toBeVisible()
  await expect(await openNotebook(page)).toHaveValue(revisedNote)

  const other = await page.context().newPage()
  try {
    await other.goto(origin + '/motion/')
    await openAccount(other)
    await openPrivate(other)
    await openAccount(page)
    await library(page).getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
    await expect(exit.getByRole('radio', { name: /^Общее устройство/ })).toBeChecked()
    await expect(button('Выйти и удалить копии')).toBeDisabled()
    await expect(button('Скачать файл урока')).toBeVisible()
    await exit.getByRole('checkbox', discardLocal).check()

    const logout = origin + '/motion/api/logout'
    await page.route(logout, route => route.fulfill({ status: 503, json: { error: { code: 'offline' } } }), { times: 1 })
    await button('Выйти и удалить копии').click()
    await expect(exit.getByRole('alert')).toContainText('Не удалось подтвердить выход')
    expect(await accountId(page, origin)).toBe(uid)
    await button('Выйти и удалить копии').click()
    await expect(exit).toBeHidden()
    await expectSignedOut(page, origin)
    await expect(other.getByRole('heading', { name: privateTitle, exact: true, level: 1 })).toBeHidden()
    await expect(page.getByRole('heading', { name: initialLesson, exact: true, level: 1 })).toBeVisible()
    await expect(await openNotebook(page)).toHaveValue(guestNote)
    await other.goto('about:blank')
    await other.goBack()
    await expect(other.getByRole('heading', { name: initialLesson, exact: true, level: 1 })).toBeVisible()
    await page.reload()
    await expect(await openNotebook(page)).toHaveValue(guestNote)
    await page.getByRole('button', libraryName).click()
    await library(page).getByRole('button', { name: 'Мои задачи', exact: true }).click()
    await expect(library(page).getByRole('button', { name: guestCopy, exact: true })).toBeVisible()
    await expect(library(page).getByRole('button', { name: privateCopy, exact: true })).toBeHidden()
    await library(page).getByRole('button', { name: 'В аккаунте', exact: true }).click()
    await signIn(page, email, password)
    await openPrivate(page)
    await openAccount(other)
    await openPrivate(other)
    await editWithoutStorage(other, secondTabNote)
    await editWithoutStorage(page, revisedNote)

    await openAccount(page)
    await library(page).getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
    await exit.getByRole('radio', { name: /^Личное устройство/ }).check()
    await button('Выйти и оставить копии').click()
    await expect(exit.getByRole('alert')).toContainText('Не удалось сохранить последние правки на устройстве')
    await expect(button('Скачать файл урока')).toBeVisible()
    expect(await accountId(page, origin)).toBe(uid)
    await page.evaluate(() => window.dispatchEvent(new Event('test-enable-storage')))
    await button('Выйти и оставить копии').click()
    await expect(exit).toBeHidden()
    await expectSignedOut(page, origin)
    await expect(await openNotebook(other)).toHaveValue(guestNote)
    const nextTeacher = await page.context().newPage()
    try {
      const colleague = 'next-board-teacher@motion.example.test'
      await beginAtBoard(nextTeacher, origin)
      await register(nextTeacher, colleague, makeTestPassword())
      await followLetter(nextTeacher, takeLink(colleague, '/motion/', 'confirm', /Движение: подтвердите адрес/))
      await accessDialog(nextTeacher).getByRole('button', { name: 'Подтвердить почту', exact: true }).click()
      await expect(library(nextTeacher).getByText(colleague, { exact: true })).toBeVisible()
      await openAccount(other)
      await expect(library(other).getByText(colleague, { exact: true })).toBeVisible()
      await expect(library(other).getByRole('button', { name: 'Открыть черновик аккаунта на этом устройстве' })).toHaveCount(0)
      await library(other).getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
      await expect(await openNotebook(other)).toHaveValue(guestNote)

      await library(nextTeacher).getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
      const nextExit = nextTeacher.getByRole('dialog', signOutTitle)
      await nextExit.getByRole('radio', { name: /^Личное устройство/ }).check()
      await nextExit.getByRole('button', { name: 'Выйти и оставить копии' }).click()
      await expect(nextExit).toBeHidden()
    } finally { await nextTeacher.close() }
    await page.reload()
    await expect(await openNotebook(page)).toHaveValue(guestNote)
    await openAccount(page)
    await signIn(page, email, password)
    await library(page).getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    await expect(page.getByRole('heading', { name: privateTitle, exact: true, level: 1 })).toBeVisible()
    await expect(await openNotebook(page)).toHaveValue(revisedNote)
    await openAccount(other)
    await expect(library(other).getByText(email, { exact: true })).toBeVisible()
    await library(other).getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    await expect(await openNotebook(other)).toHaveValue(secondTabNote)

    await openAccount(page)
    await library(page).getByRole('button', { name: 'Выйти из аккаунта', exact: true }).click()
    await exit.getByRole('checkbox', discardLocal).check()
    await button('Выйти и удалить копии').click()
    await expect(exit).toBeHidden()
    await expect(await openNotebook(other)).toHaveValue(guestNote)
    await openAccount(page)
    await signIn(page, email, password)
    await openAccount(other)
    await expect(library(other).getByText(email, { exact: true })).toBeVisible()
    await expect(library(other).getByRole('button', { name: 'Открыть черновик аккаунта на этом устройстве' })).toHaveCount(0)
    await library(other).getByRole('button', { name: 'Закрыть библиотеку', exact: true }).click()
    await expect(await openNotebook(other)).toHaveValue(guestNote)
  } finally { await other.close() }
})

test('keeps an interrupted save through registration, email correction and confirmation', async ({ page, motionHost }) => {
  const { origin, takeLink } = motionHost
  const title = 'Черновик встречи для класса'
  const wrongEmail = 'mistyped-save-teacher@motion.example.test'
  const correctedEmail = 'save-teacher@motion.example.test'
  const password = makeTestPassword()
  await beginThroughSave(page, origin, title)
  await register(page, wrongEmail, password)

  const access = page.getByRole('dialog', saveAccessTitle)
  await access.getByRole('button', { name: 'Изменить адрес', exact: true }).click()
  const email = access.getByLabel('Почта', { exact: true })
  await expect(email).toBeFocused()
  await expect(email).toHaveValue(wrongEmail)
  await email.fill(correctedEmail)
  await access.getByLabel('Пароль', { exact: true }).fill(password)
  await access.getByRole('button', { name: 'Отправить ссылку для подтверждения', exact: true }).click()
  await expect(access.getByText(correctedEmail, { exact: true })).toBeVisible()
  await expect(access.getByText(wrongEmail, { exact: true })).toBeHidden()
  await expectSignedOut(page, origin)

  const confirmation = takeLink(correctedEmail, '/motion/', 'confirm', /Движение: подтвердите адрес/)
  await followLetter(page, confirmation)
  await expect(access.getByText(title, { exact: true })).toBeVisible()
  await access.getByRole('button', { name: 'Подтвердить почту', exact: true }).click()
  const save = page.getByRole('dialog', saveTitle)
  await expect(save.getByLabel('Название версии', { exact: true })).toHaveValue(title)
  await expect(save.getByRole('radio', { name: 'В аккаунте', exact: true })).toBeChecked()
  await expect(save.getByText(correctedEmail, { exact: true })).toBeVisible()
  const uid = await accountId(page, origin)
  const lessons = await page.request.get(origin + '/motion/api/lessons', { headers: { 'x-expected-account': uid } })
  expect(lessons.ok()).toBe(true)
  expect(await lessons.json()).toMatchObject({ lessons: [] })
})

test('asks for a new password when a registration letter is opened in another browser', async ({
  browser, page, motionHost,
}) => {
  const { origin, takeLink } = motionHost
  const email = 'cross-browser-teacher@motion.example.test'
  await beginAtBoard(page, origin)
  await register(page, email, makeTestPassword())
  const confirmation = takeLink(email, '/motion/', 'confirm', /Движение: подтвердите адрес/)

  const fresh = await browser.newContext()
  await motionHost.keepRequestsLocal(fresh)
  try {
    const reader = await fresh.newPage()
    await followLetter(reader, confirmation)
    await accessDialog(reader).getByRole('button', { name: 'Подтвердить почту', exact: true }).click()
    await expect(accessDialog(reader).getByText('Ссылка открыта в другом браузере.', { exact: false })).toBeVisible()
    await expectSignedOut(reader, origin)
    await enterResetPassword(reader, makeTestPassword())
    await expect(library(reader).getByText(email, { exact: true })).toBeVisible()
    await expectSignedOut(page, origin)

    await followLetter(page, confirmation)
    await accessDialog(page).getByRole('button', { name: 'Подтвердить почту', exact: true }).click()
    await expect(accessDialog(page).getByRole('heading', expiredHeading)).toBeVisible()
  } finally {
    await fresh.close()
  }
})

test('preserves the legacy subject while a verified teacher changes the shared password in Motion', async ({
  browser, page, motionHost,
}) => {
  const { origin, takeLink } = motionHost
  const email = 'legacy-teacher@motion.example.test'
  const legacyPassword = makeTestPassword()
  const nextPassword = makeTestPassword()
  const headers = { origin, 'Accept-Language': 'ru' }
  const legacy = await page.request.post(origin + '/api/auth/register', {
    headers, data: { email, password: legacyPassword },
  })
  expect(legacy.status()).toBe(204)
  const confirmation = takeLink(email, '/stereometry/', 'confirm', /Стереометрия: подтвердите адрес/)
  const confirmed = await page.request.post(origin + '/api/auth/confirm', {
    headers, data: { token: new URLSearchParams(confirmation.hash.slice(1)).get('confirm') },
  })
  expect(confirmed.status()).toBe(204)
  const uid = await accountId(page, origin)

  const recovery = await page.request.post(origin + '/api/auth/send-link', { headers, data: { email } })
  expect(recovery.status()).toBe(204)
  takeLink(email, '/stereometry/', 'reset', /Стереометрия: восстановление доступа/)

  await page.goto(origin + '/motion/')
  await openAccount(page)
  await expect(library(page).getByText(email, { exact: true })).toBeVisible()
  await library(page).getByRole('button', { name: 'Изменить пароль', exact: true }).click()
  const current = library(page).getByLabel('Текущий пароль', { exact: true })
  const next = accessDialog(page).getByLabel('Новый пароль', { exact: true })
  const save = library(page).getByRole('button', { name: 'Сохранить новый пароль', exact: true })
  await current.fill(makeTestPassword())
  await next.fill(nextPassword)
  await save.click()
  await expect(library(page).getByRole('alert')).toHaveText('Текущий пароль введён неверно.')
  await current.fill(legacyPassword)
  await next.fill(nextPassword)
  await save.click()
  await expect(library(page).getByText('Пароль изменён.', { exact: true })).toBeVisible()
  expect(await accountId(page, origin)).toBe(uid)

  const other = await browser.newContext()
  await motionHost.keepRequestsLocal(other)
  try {
    const signInPage = await other.newPage()
    await beginAtBoard(signInPage, origin)
    await signIn(signInPage, email, legacyPassword)
    await expect(library(signInPage).getByRole('alert')).toHaveText('Проверьте адрес почты и пароль.')
    await signIn(signInPage, email, nextPassword)
    await expect(library(signInPage).getByText(email, { exact: true })).toBeVisible()
    expect(await accountId(signInPage, origin)).toBe(uid)

    const colleague = 'switch-teacher@motion.example.test'
    const colleaguePassword = makeTestPassword()
    const registerOther = await page.request.post(origin + '/api/auth/register', {
      headers, data: { email: colleague, password: colleaguePassword },
    })
    expect(registerOther.status()).toBe(204)
    const colleagueLink = takeLink(colleague, '/stereometry/', 'confirm', /Стереометрия: подтвердите адрес/)
    const confirmOther = await page.request.post(origin + '/api/auth/confirm', {
      headers, data: { token: new URLSearchParams(colleagueLink.hash.slice(1)).get('confirm') },
    })
    expect(confirmOther.status()).toBe(204)
    const colleagueId = await accountId(page, origin)

    await library(signInPage).getByRole('button', { name: 'Изменить пароль', exact: true }).click()
    await library(signInPage).getByLabel('Текущий пароль', { exact: true }).fill(nextPassword)
    await library(signInPage).getByLabel('Новый пароль', { exact: true }).fill(makeTestPassword())
    const switched = await signInPage.request.post(origin + '/api/auth/login', {
      headers, data: { email: colleague, password: colleaguePassword },
    })
    expect(switched.status()).toBe(204)
    const change = signInPage.waitForResponse(response =>
      new URL(response.url()).pathname === '/api/auth/password' && response.request().method() === 'POST')
    await library(signInPage).getByRole('button', { name: 'Сохранить новый пароль', exact: true }).click()
    const rejected = await change
    expect(rejected.status()).toBe(409)
    expect((await rejected.json()).error.code).toBe('account-mismatch')
    expect(await accountId(signInPage, origin)).toBe(colleagueId)
    await expect(library(signInPage).getByText(colleague, { exact: true })).toBeVisible()
  } finally {
    await other.close()
  }
})

test.describe('provider return', () => {
  test.use({ fakeGoogle: true })

  test('returns to Motion after provider approval, cancellation and failed exchange', async ({
    browser, motionHost,
  }) => {
    const { origin } = motionHost
    const outcomes = [
      { query: { code: 'approved' }, alert: undefined },
      { query: { error: 'access_denied' }, alert: 'Вход отменён. Вы можете выбрать другой способ входа.' },
      { query: { code: 'refused' }, alert: 'Не удалось завершить вход. Попробуйте ещё раз или войдите по почте и паролю.' },
    ] as const
    for (const { query, alert } of outcomes) {
      const context = await browser.newContext()
      await motionHost.keepRequestsLocal(context)
      try {
        // Only provider consent and exchange are simulated. The shared host handles the
        // browser redirect, state validation, callback outcome and real session.
        motionHost.configureConsent(query)
        const reader = await context.newPage()
        await beginAtBoard(reader, origin)
        await reader.getByRole('link', { name: 'Войти через Google', exact: true }).click()
        if (alert) {
          await expect(library(reader).getByRole('alert')).toHaveText(alert)
          await expect(accessDialog(reader).getByRole('heading', signInHeading)).toBeVisible()
          await expectSignedOut(reader, origin)
        } else {
          await expect(library(reader).getByText(oauthTeacher, { exact: true })).toBeVisible()
          await expect(library(reader).getByRole('heading', { name: 'Библиотека в аккаунте', exact: true })).toBeVisible()
          expect(await accountId(reader, origin)).toMatch(/^[a-f\d-]{36}$/)
        }
        await expect(reader).toHaveURL(origin + '/motion/')
      } finally {
        await context.close()
      }
    }
  })

  test('keeps an interrupted save through provider cancellation and retry', async ({ page, motionHost }) => {
    const { origin } = motionHost
    const title = 'Название урока для сохранения'
    motionHost.configureConsent({ error: 'access_denied' })
    await beginThroughSave(page, origin, title)
    const access = page.getByRole('dialog', saveAccessTitle)
    const provider = access.getByRole('link', { name: 'Войти через Google', exact: true })
    await provider.click()
    await expect(access.getByRole('alert')).toContainText('Вход отменён.')
    await expect(access.getByText(title, { exact: true })).toBeVisible()
    await expectSignedOut(page, origin)

    motionHost.configureConsent({ code: 'approved' })
    await provider.click()
    const save = page.getByRole('dialog', saveTitle)
    await expect(save.getByLabel('Название версии', { exact: true })).toHaveValue(title)
    await expect(save.getByRole('radio', { name: 'В аккаунте', exact: true })).toBeChecked()
    await expect(save.getByText(oauthTeacher, { exact: true })).toBeVisible()
  })

})

test.describe('English account access', () => {
  test.use({ fakeGoogle: true })

  test('keeps English through provider cancellation, register, sign-out and recovery', async ({ page, motionHost }) => {
    const { origin, takeLink } = motionHost
    const email = 'english-teacher@motion.example.test'
    const password = makeTestPassword()
    const access = (name: string) => page.getByRole('region', { name, exact: true })
    const signInForm = access('Sign in to Math Platform')

    const signIn = page.getByRole('banner').getByRole('button', { name: 'Sign in', exact: true })

    await page.goto(origin + '/motion/?lang=en')
    await signIn.click()
    motionHost.configureConsent({ error: 'access_denied' })
    await signInForm.getByRole('link', { name: 'Sign in with Google' }).click()
    await expect(signInForm.getByRole('alert')).toContainText('Sign-in was cancelled.')
    expect(new URL(page.url()).search).toBe('?lang=en')

    await signInForm.getByLabel('Email', { exact: true }).fill(email)
    await signInForm.getByLabel('Password', { exact: true }).fill(password)
    await signInForm.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(signInForm.getByRole('alert')).toHaveText('Check your email address and password.')

    await signInForm.getByRole('button', { name: 'Create an account' }).click()
    const registration = access('Create an account')
    await registration.getByLabel('Email', { exact: true }).fill(email)
    await registration.getByLabel('Password', { exact: true }).fill(password)
    await registration.getByRole('button', { name: 'Send confirmation link' }).click()
    await expect(access('Check your email').getByText(email, { exact: true })).toBeVisible()

    const confirmation = takeLink(email, '/motion/', 'confirm', /Motion: confirm your email address/)
    expect(confirmation.search).toBe('?lang=en')
    await followLetter(page, confirmation)
    expect(new URL(page.url()).search).toBe('?lang=en')
    await access('Confirm your email').getByRole('button', { name: 'Confirm email' }).click()

    const account = access('Account lessons')
    await expect(account.getByText(email, { exact: true })).toBeVisible()
    const uid = await accountId(page, origin)
    await account.getByRole('button', { name: 'Sign out', exact: true }).click()
    const signOut = page.getByRole('dialog', { name: 'Sign out', exact: true })
    await signOut.getByRole('radio', { name: /Personal device/ }).check()
    await signOut.getByRole('button', { name: 'Sign out and keep copies' }).click()
    await expect(signOut).toBeHidden()
    await expectSignedOut(page, origin)

    await signIn.click()
    await signInForm.getByRole('button', { name: 'Forgot password?' }).click()
    const recover = access('Reset your password')
    await recover.getByLabel('Email', { exact: true }).fill(email)
    await recover.getByRole('button', { name: 'Send link' }).click()
    await expect(access('Check your email').getByText(email, { exact: true })).toBeVisible()

    const reset = takeLink(email, '/motion/', 'reset', /Motion: reset your password/)
    expect(reset.search).toBe('?lang=en')
    await followLetter(page, reset)
    expect(new URL(page.url()).search).toBe('?lang=en')
    const passwordReset = access('Set a new password')
    await passwordReset.getByLabel('New password').fill(makeTestPassword())
    await passwordReset.getByRole('button', { name: 'Save password and sign in' }).click()
    await expect(account.getByText(email, { exact: true })).toBeVisible()
    expect(await accountId(page, origin)).toBe(uid)
  })
})
