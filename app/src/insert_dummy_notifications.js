const mysql = require('mysql2/promise');
require('dotenv').config();

async function insertDummyNotifications() {
    let connection;
    
    try {
        connection = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '',
            database: process.env.DB_NAME || 'cyclist_foundation'
        });

        console.log('Connected to database successfully!');
        
        // Sample dummy notifications
        const dummyNotifications = [
            // Post Like Notifications
            {
                user_id: 1, actor_id: 2, type: 'post_like', 
                message: 'Sarah liked your post', 
                content: null, post_id: 1, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            },
            {
                user_id: 1, actor_id: 3, type: 'post_like', 
                message: 'John liked your post', 
                content: null, post_id: 1, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 2 * 60 * 60 * 1000) // 2 hours ago
            },
            {
                user_id: 2, actor_id: 1, type: 'post_like', 
                message: 'Mike liked your post', 
                content: null, post_id: 2, blog_id: null, 
                is_read: 1, created_at: new Date(Date.now() - 3 * 60 * 60 * 1000) // 3 hours ago
            },
            
            // Blog Like Notifications
            {
                user_id: 1, actor_id: 2, type: 'blog_like', 
                message: 'Sarah liked your blog', 
                content: null, post_id: null, blog_id: 1, 
                is_read: 0, created_at: new Date(Date.now() - 45 * 60 * 1000) // 45 minutes ago
            },
            {
                user_id: 1, actor_id: 4, type: 'blog_like', 
                message: 'Emma liked your blog', 
                content: null, post_id: null, blog_id: 1, 
                is_read: 0, created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            },
            
            // Post Comment Notifications
            {
                user_id: 1, actor_id: 2, type: 'post_comment', 
                message: 'Sarah commented on your post', 
                content: 'Amazing cycling route! I tried it last weekend and loved it! 🚴‍♀️', 
                post_id: 1, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 20 * 60 * 1000) // 20 minutes ago
            },
            {
                user_id: 1, actor_id: 3, type: 'post_comment', 
                message: 'John commented on your post', 
                content: 'Great tips for beginners! Thanks for sharing.', 
                post_id: 1, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            },
            {
                user_id: 2, actor_id: 1, type: 'post_comment', 
                message: 'Mike commented on your post', 
                content: 'I agree with your safety recommendations. Very important for cyclists!', 
                post_id: 2, blog_id: null, 
                is_read: 1, created_at: new Date(Date.now() - 3 * 60 * 60 * 1000) // 3 hours ago
            },
            
            // Blog Comment Notifications
            {
                user_id: 1, actor_id: 3, type: 'blog_comment', 
                message: 'John commented on your blog', 
                content: 'Excellent article! Really helped me understand the benefits of cycling. Keep up the great work!', 
                post_id: null, blog_id: 1, 
                is_read: 0, created_at: new Date(Date.now() - 25 * 60 * 1000) // 25 minutes ago
            },
            {
                user_id: 1, actor_id: 4, type: 'blog_comment', 
                message: 'Emma commented on your blog', 
                content: 'I shared this with my cycling group. Everyone found it very informative!', 
                post_id: null, blog_id: 1, 
                is_read: 0, created_at: new Date(Date.now() - 2 * 60 * 60 * 1000) // 2 hours ago
            },
            
            // Recent unread notifications (last 7 days)
            {
                user_id: 1, actor_id: 2, type: 'post_like', 
                message: 'Sarah liked your post', 
                content: null, post_id: 5, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000) // 1 day ago
            },
            {
                user_id: 1, actor_id: 3, type: 'blog_like', 
                message: 'John liked your blog', 
                content: null, post_id: null, blog_id: 2, 
                is_read: 0, created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) // 2 days ago
            },
            {
                user_id: 1, actor_id: 4, type: 'post_comment', 
                message: 'Emma commented on your post', 
                content: 'This is exactly what I needed! Thanks for the detailed explanation.', 
                post_id: 6, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) // 3 days ago
            },
            
            // Older read notifications (last 30 days)
            {
                user_id: 1, actor_id: 2, type: 'post_like', 
                message: 'Sarah liked your post', 
                content: null, post_id: 7, blog_id: null, 
                is_read: 1, created_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) // 10 days ago
            },
            {
                user_id: 1, actor_id: 3, type: 'blog_comment', 
                message: 'John commented on your blog', 
                content: 'Great insights! Looking forward to more posts like this.', 
                post_id: null, blog_id: 4, 
                is_read: 1, created_at: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) // 15 days ago
            },
            
            // Very old notifications (more than 30 days)
            {
                user_id: 1, actor_id: 2, type: 'post_like', 
                message: 'Sarah liked your post', 
                content: null, post_id: 9, blog_id: null, 
                is_read: 1, created_at: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000) // 35 days ago
            },
            {
                user_id: 1, actor_id: 3, type: 'blog_like', 
                message: 'John liked your blog', 
                content: null, post_id: null, blog_id: 5, 
                is_read: 1, created_at: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) // 40 days ago
            },
            
            // Multiple notifications from same user
            {
                user_id: 1, actor_id: 5, type: 'post_like', 
                message: 'Alex liked your post', 
                content: null, post_id: 11, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 5 * 60 * 1000) // 5 minutes ago
            },
            {
                user_id: 1, actor_id: 5, type: 'blog_like', 
                message: 'Alex liked your blog', 
                content: null, post_id: null, blog_id: 6, 
                is_read: 0, created_at: new Date(Date.now() - 10 * 60 * 1000) // 10 minutes ago
            },
            {
                user_id: 1, actor_id: 5, type: 'post_comment', 
                message: 'Alex commented on your post', 
                content: 'Fantastic work! I\'ve been following your posts for a while now.', 
                post_id: 12, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 15 * 60 * 1000) // 15 minutes ago
            },
            
            // Long comments to test text truncation
            {
                user_id: 1, actor_id: 6, type: 'post_comment', 
                message: 'Lisa commented on your post', 
                content: 'This is such a comprehensive guide! I\'ve been cycling for years but still learned so many new things from your post. The section about bike maintenance was particularly helpful. I\'ve already shared this with my cycling club and everyone is raving about it. Keep up the amazing work! 🚴‍♀️✨', 
                post_id: 13, blog_id: null, 
                is_read: 0, created_at: new Date(Date.now() - 30 * 60 * 1000) // 30 minutes ago
            },
            {
                user_id: 1, actor_id: 7, type: 'blog_comment', 
                message: 'David commented on your blog', 
                content: 'Wow, this blog post really opened my eyes to the environmental benefits of cycling. I never realized how much of an impact switching from driving to cycling could have. Your statistics and research are impressive. I\'m definitely going to try to cycle more often now. Thank you for this eye-opening article!', 
                post_id: null, blog_id: 7, 
                is_read: 0, created_at: new Date(Date.now() - 1 * 60 * 60 * 1000) // 1 hour ago
            }
        ];

        // Insert each notification
        let insertedCount = 0;
        for (const notification of dummyNotifications) {
            try {
                const query = `
                    INSERT INTO notifications (user_id, actor_id, type, message, content, post_id, blog_id, is_read, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `;
                
                await connection.execute(query, [
                    notification.user_id,
                    notification.actor_id,
                    notification.type,
                    notification.message,
                    notification.content,
                    notification.post_id,
                    notification.blog_id,
                    notification.is_read,
                    notification.created_at
                ]);
                
                insertedCount++;
                console.log(`✅ Inserted notification: ${notification.message}`);
            } catch (error) {
                console.error(`❌ Error inserting notification: ${notification.message}`, error.message);
            }
        }

        console.log(`\n🎉 Successfully inserted ${insertedCount} dummy notifications!`);
        console.log('\n📱 You can now test the notification system:');
        console.log('1. Open the app and go to the home screen');
        console.log('2. Tap the bell icon to see notifications');
        console.log('3. Test the filter tabs (All, Last 7 days, Last 30 days)');
        console.log('4. Try long-pressing notifications to delete them');
        
    } catch (error) {
        console.error('❌ Error connecting to database:', error.message);
        console.log('\n💡 Make sure:');
        console.log('1. Database is running');
        console.log('2. Environment variables are set correctly');
        console.log('3. Notifications table exists (run create_notifications_table.sql first)');
    } finally {
        if (connection) {
            await connection.end();
        }
    }
}

// Run the script
insertDummyNotifications();
