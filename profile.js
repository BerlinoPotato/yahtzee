import {escape} from './js/html.js';
import {diceSets,diceSetFor,isDiceSet,portraitMarkup} from './js/dice-sets.mjs';

const maxAvatarLength = 16384;
const jpegPrefix = 'data:image/jpeg;base64,';
const jpegPattern = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/;

export function avatarMarkup(player) {
  const value = player?.avatar;
  if (typeof value !== 'string' || value.length > maxAvatarLength || !jpegPattern.test(value)) return '';
  return '<img class="player-avatar" alt="" width="32" height="32" src="' + value + '">';
}

export function diceSetIcon(player) {
  const theme = diceSetFor(player?.diceSet);
  return '<svg class="dice-set-icon" role="img" aria-label="' + theme.name + ' dice" viewBox="0 0 64 64" width="20" height="20">' +
    '<title>' + theme.name + ' dice</title><rect width="64" height="64" rx="10" fill="' + theme.body + '"/>' +
    (theme.portrait ? portraitMarkup(theme) : (theme.motif ? '<path d="' + theme.motif + '" fill="' + theme.accent + '"/>' : '') +
    '<g fill="' + theme.pip + '"><circle cx="16" cy="16" r="6"/><circle cx="48" cy="16" r="6"/>' +
    '<circle cx="32" cy="32" r="6"/><circle cx="16" cy="48" r="6"/><circle cx="48" cy="48" r="6"/></g>') + '</svg>';
}

function diceSetPicker(player) {
  const current = diceSetFor(player.diceSet);
  const choices = Object.entries(diceSets).map(([id,theme]) =>
    '<label class="dice-choice"><input type="radio" name="diceSet" value="' + id + '"' +
    (theme === current ? ' checked' : '') + '><span class="dice-swatch">' +
    '<span aria-hidden="true">' + diceSetIcon({diceSet:id}) + '</span>' + theme.name + '</span></label>');
  return '<fieldset class="dice-gallery"><legend>Dice set</legend><div>' + choices.join('') + '</div></fieldset>';
}

export function profileEditor(players,{diceSetsEnabled=true}={}) {
  if (!players.length) return '';
  const forms = players.map(player => {
    const picture = avatarMarkup(player);
    const name = player.name || 'Player ' + (Number(player.id) + 1);
    return '<form data-profile-slot="' + escape(player.id) + '">' +
      '<strong>' + picture + escape(name) + (player.robot ? ' · Robot' : '') + '</strong>' +
      '<label>Display name<input name="profileName" maxlength="60" value="' + escape(player.name) + '"></label>' +
      (diceSetsEnabled ? diceSetPicker(player) : '') +
      '<label>Picture<input name="profilePicture" type="file" accept="image/jpeg,image/png,image/webp"></label>' +
      (picture ? '<label class="remove-picture"><input name="removePicture" type="checkbox"> Remove picture</label>' : '') +
      '</form>';
  }).join('');
  return '<details class="profile-editor"><summary>Player profiles</summary><p class="note">Changes apply to this game.</p>' + forms +
    '<form data-save-profiles><button type="submit" class="primary">Save all changes</button></form></details>';
}

export async function readAvatar(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 20 * 1024 * 1024)
    throw new Error('Choose a JPEG, PNG or WebP picture under 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve,reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('This picture could not be opened.'));
      image.src = url;
    });
    const side = Math.min(image.naturalWidth,image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const context = canvas.getContext('2d');
    context.fillStyle = '#f5f3e9';
    context.fillRect(0,0,96,96);
    context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,96,96);
    for (const quality of [0.84,0.65,0.45]) {
      const encoded = canvas.toDataURL('image/jpeg',quality);
      if (encoded.startsWith(jpegPrefix) && encoded.length <= maxAvatarLength) return encoded;
    }
    throw new Error('This picture could not be saved as a thumbnail.');
  } finally { URL.revokeObjectURL(url); }
}

export async function profileChanges(form,player,skipUnchanged=false) {
  const fields = form.elements;
  const name = fields.profileName.value.trim();
  const changes = {slot:String(form.dataset.profileSlot)};
  if (name !== (player.name || '')) {
    if (!name || name.length > 60) throw new Error('Enter a name of 1–60 characters.');
    changes.name = name;
  }
  if (fields.diceSet && fields.diceSet.value !== (player.diceSet || 'ivory')) {
    if (!isDiceSet(fields.diceSet.value)) throw new Error('Choose a dice set.');
    changes.diceSet = fields.diceSet.value;
  }
  const file = fields.profilePicture.files[0];
  if (file && fields.removePicture?.checked) throw new Error('Choose a new picture or remove the current one.');
  if (file) changes.avatar = await readAvatar(file);
  else if (fields.removePicture?.checked) changes.avatar = null;
  if (Object.keys(changes).length === 1) {
    if (skipUnchanged) return null;
    throw new Error('Change the name, picture or dice set first.');
  }
  return changes;
}

export async function rosterChanges(editor) {
  const changes=[];
  for (const form of editor.querySelectorAll('form[data-profile-slot]')) {
    const original = {name:form.elements.profileName.defaultValue,
      diceSet:form.querySelector('[name="diceSet"][checked]')?.value};
    try {
      const entry=await profileChanges(form,original,true);
      if (entry) changes.push(entry);
    } catch (error) {
      throw new Error((original.name || 'Player '+(Number(form.dataset.profileSlot)+1)) + ' — ' + error.message);
    }
  }
  if (!changes.length) throw new Error('Change a name, picture or dice set first.');
  return changes;
}
