const mysql = require('mysql2/promise');

async function testImageUrls() {
  try {
    const connection = await mysql.createConnection({
      host: 'localhost',
      user: 'root',
      password: '',
      database: 'cyclist'
    });

    console.log('Connected to database');

    // Get communities data
    const [rows] = await pool.query(`
      SELECT 
        c.community_id, 
        c.name, 
        c.picture, 
        c.description, 
        c.created_at,
        (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.community_id) AS member_count,
        (SELECT COUNT(*) FROM community_posts cp WHERE cp.community_id = c.community_id) AS post_count
      FROM communities c
      ORDER BY c.created_at DESC
    `);

    console.log('Raw database data:');
    console.log(JSON.stringify(rows, null, 2));

    // Simulate URL generation
    const url = 'http://192.168.0.107:6001';
    const communitiesWithUrls = rows.map(community => ({
      ...community,
      picture: community.picture ? `${url}/uploads/communities/${community.picture}` : null
    }));

    console.log('\nWith generated URLs:');
    console.log(JSON.stringify(communitiesWithUrls, null, 2));

    await connection.end();
  } catch (error) {
    console.error('Error:', error);
  }
}

testImageUrls();

