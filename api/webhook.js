const { Telegraf } = require('telegraf');
const axios = require('axios');

const BOT_TOKEN = process.env.BOT_TOKEN;
const FB_ACCESS_TOKEN = process.env.FB_ACCESS_TOKEN;

if (!BOT_TOKEN || !FB_ACCESS_TOKEN) {
    console.error('Thiếu BOT_TOKEN hoặc FB_ACCESS_TOKEN trong Environment Variables');
}

const bot = new Telegraf(BOT_TOKEN);

// Hàm gọi Facebook API với xử lý lỗi chi tiết
async function callFacebookAPI(uid) {
    const fields = 'id,name,first_name,last_name,gender,locale,link,verified,birthday,relationship_status,hometown,location';
    
    const url = `https://graph.facebook.com/v16.0/${uid}?fields=${fields}&access_token=${FB_ACCESS_TOKEN}`;
    
    try {
        const response = await axios.get(url, { timeout: 10000 });
        return response.data;
    } catch (error) {
        if (error.response && error.response.data && error.response.data.error) {
            return { error: error.response.data.error.message };
        }
        return { error: 'Không thể kết nối đến Facebook API' };
    }
}

// Hàm chuyển link sang UID
async function getUIDFromLink(link) {
    let username = link.trim();
    
    // Trích xuất username từ link
    const patterns = [
        /(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/(?:profile\.php\?id=)?([^/?&\s]+)/i,
        /(?:https?:\/\/)?(?:www\.)?fb\.com\/([^/?&\s]+)/i,
        /(?:https?:\/\/)?fb\.me\/([^/?&\s]+)/i
    ];
    
    for (const pattern of patterns) {
        const match = link.match(pattern);
        if (match) {
            username = match[1];
            break;
        }
    }
    
    if (/^\d+$/.test(username)) {
        return { uid: username };
    }
    
    try {
        const url = `https://graph.facebook.com/v16.0/${username}?access_token=${FB_ACCESS_TOKEN}`;
        const response = await axios.get(url, { timeout: 10000 });
        return { uid: response.data.id };
    } catch (error) {
        if (error.response && error.response.data && error.response.data.error) {
            return { error: error.response.data.error.message };
        }
        return { error: 'Không thể chuyển đổi link sang UID' };
    }
}

// Format kết quả
function formatResult(data) {
    let msg = `📋 *THÔNG TIN FACEBOOK*\n\n`;
    msg += `🆔 *ID:* \`${data.id}\`\n`;
    msg += `👤 *Tên:* ${data.name || 'Không có'}\n`;
    if (data.first_name) msg += `📛 *Tên:* ${data.first_name}\n`;
    if (data.last_name) msg += `📛 *Họ:* ${data.last_name}\n`;
    if (data.gender) {
        const gender = data.gender === 'male' ? 'Nam' : (data.gender === 'female' ? 'Nữ' : data.gender);
        msg += `⚥ *Giới tính:* ${gender}\n`;
    }
    if (data.locale) msg += `🌐 *Ngôn ngữ:* ${data.locale}\n`;
    if (data.birthday) msg += `🎂 *Sinh nhật:* ${data.birthday}\n`;
    if (data.relationship_status) msg += `💑 *Mối quan hệ:* ${data.relationship_status}\n`;
    if (data.hometown && data.hometown.name) msg += `🏠 *Quê quán:* ${data.hometown.name}\n`;
    if (data.location && data.location.name) msg += `📍 *Địa điểm:* ${data.location.name}\n`;
    if (data.verified) msg += `✅ *Tài khoản xác minh:* Có\n`;
    if (data.link) msg += `\n🔗 [Xem profile](${data.link})`;
    
    return msg;
}

bot.start(ctx => {
    ctx.replyWithMarkdown(
        `👋 *Chào ${ctx.from.first_name}!*\n\n` +
        `🤖 *BOT CHECK INFO FACEBOOK*\n\n` +
        `📌 *Cách dùng:*\n` +
        `• Gửi UID (dãy số) hoặc link Facebook\n` +
        `• Bot sẽ trả về thông tin công khai\n\n` +
        `📎 *Ví dụ:*\n` +
        `• \`4\`\n` +
        `• \`facebook.com/zuck\`\n\n` +
        `🆘 *Lệnh:* /help`
    );
});

bot.help(ctx => {
    ctx.reply(
        `📚 HƯỚNG DẪN\n\n` +
        `• Gửi UID: 1000123456789\n` +
        `• Gửi link: facebook.com/username\n\n` +
        `Bot sẽ tự động nhận diện và trả về thông tin.`
    );
});

bot.on('text', async ctx => {
    const msg = ctx.message.text.trim();
    
    if (msg.startsWith('/')) return;
    
    // Kiểm tra xem là UID hay link
    const isUID = /^\d+$/.test(msg);
    const isLink = /facebook\.com|fb\.com|fb\.me/i.test(msg);
    
    if (!isUID && !isLink) return;
    
    ctx.reply('⏳ Đang kiểm tra...');
    
    let uid = msg;
    
    if (isLink) {
        const result = await getUIDFromLink(msg);
        if (result.error) {
            return ctx.reply(`❌ Lỗi: ${result.error}`);
        }
        uid = result.uid;
    }
    
    const data = await callFacebookAPI(uid);
    
    if (data.error) {
        if (data.error.includes('token')) {
            return ctx.reply('❌ Token Facebook không hợp lệ hoặc đã hết hạn.');
        }
        if (data.error.includes('Unsupported get request')) {
            return ctx.reply('❌ UID không tồn tại hoặc không thể truy cập.');
        }
        return ctx.reply(`❌ Lỗi: ${data.error}`);
    }
    
    ctx.replyWithMarkdown(formatResult(data), { disable_web_page_preview: false });
});

// Webhook handler cho Vercel
module.exports = async (req, res) => {
    if (req.method === 'POST') {
        try {
            await bot.handleUpdate(req.body);
            res.status(200).json({ ok: true });
        } catch (err) {
            console.error(err);
            res.status(500).json({ error: err.message });
        }
    } else {
        res.status(200).send('Bot Telegram Facebook đang hoạt động!');
    }
};
